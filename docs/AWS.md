# AWS 上线准备 · EC2 与 Docker Compose

当前只有本地演练和配置模板。未授权访问 AWS、开通资源、发布镜像或开放公网。本文的预算、告警和恢复目标均为规划值。

## 首选拓扑

先用单台 Linux EC2 运行 [生产 Compose](../compose.production.yaml)。适合低流量作品集，运维对象少，代价是主机、MongoDB 和本地卷形成单点故障。Redis 只缓存目录，离线时 API 直接访问 MongoDB。API 进程无持久会话依赖，镜像、内部探针和外部密钥可沿用到 ECS。迁移前先将数据库与缓存移出应用主机，按任务拆分身份，重做负载均衡与可信代理边界，不能把本地卷直接当作多任务共享存储。

```mermaid
flowchart LR
  Browser[浏览器] -->|HTTPS 443| Nginx[Nginx]
  Nginx -->|内部 3000| API[NestJS]
  API -->|认证| Mongo[MongoDB]
  API -. 可选 .-> Redis[Redis]
  Mongo --> Disk[加密 EBS]
  Host[EC2 主机角色] --> Logs[CloudWatch Logs]
  Host --> Secrets[Secrets Manager]
```

## 网络与访问控制

- [Security Group](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-security-groups.html) 初期入站仅允许验收人员 IP 段的 TCP 443。公开展示前另行授权扩大范围。无入站 SSH、80、3000、27017 或 6379。IPv6 需独立评审。主机维护优先使用受控的 Systems Manager 会话。出站按实际镜像仓库、更新源、日志与密钥端点规划 HTTPS，保留 DNS 和校时。不要把 SG 当作域名过滤器。
- 模板默认仅绑定 127.0.0.1。MongoDB 与 Redis 仅在内部 data 网络，Nginx 与 API 共享 edge。上线前检查 172.30.71.0/24 与宿主路由没有冲突。若需改网段，必须同步修改代理地址和 TRUSTED_PROXY。
- [Nginx](../deploy/nginx.production.conf) 直接终止 TLS 1.2/1.3。正式证书用受控 DNS 验证和续期，私钥只挂载给 Web。外部不暴露健康检查和 Swagger。代理覆盖 X-Forwarded-For、Host 和 Proto，清除 Forwarded。Express 只信任 Nginx 的固定地址，不能直接在前面加 ALB 或 CDN。[Express 代理文档](https://expressjs.com/en/guide/behind-proxies.html)
- Nginx 按客户端 IP 将普通 API 设为每秒 3 次、突发 25 次，登录注册每分钟 15 次、突发 5 次。NestJS 另有每分钟 180 次全局和 15 次认证限制，单进程计数。多实例前需要统一限流。共享出口可能误伤，监控 429。
- 要求 [IMDSv2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html)，主机代理使用跳数 1 并阻止容器访问 metadata。应用不需要 AWS SDK 或长期访问密钥。

## 权限和密钥

[主机角色示例](../deploy/iam-runtime.example.json) 仅为离线模板。替换所有 REGION、ACCOUNT_ID、完整 secret ARN 等占位符，经 IAM Access Analyzer 审核后再申请授权。仅允许拉取指定 ECR 仓库、读取两个应用秘密和向预建日志组写入。ECR 的授权令牌操作使用通配资源。若使用自管 KMS key，另按 key ARN 和服务条件评估 Decrypt。CI 发布角色、主机角色、数据库初始化角色、备份和恢复角色分离。主机运行角色不应有发布、删除备份、读取 Mongo root 或创建资源权限。[IAM 最小权限](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)

由受控主机流程把 [Secrets Manager](https://docs.aws.amazon.com/secretsmanager/latest/userguide/best-practices.html) 中的值写入仓库外的临时内存目录。PE_SECRET_DIR 必须是绝对路径。父目录仅允许负责人进入，各文件按容器 UID 授予只读权限。不要把值、环境输出或归档写进镜像、Git 或日志。

| 文件 | 用途 |
| --- | --- |
| jwt | 高熵随机值，至少 32 字符。轮换会令现有 JWT 失效 |
| mongo_url | 含 URL 编码密码的 MongoDB URI，用户名 explorer_api，主机 mongo，库 explorer，authSource=explorer |
| mongo_root | 仅供 MongoDB 初始化及受控维护，独立随机值。API 不挂载 |
| tls_cert / tls_key | 证书链和私钥，独立证书管理流程提供 |

[初始化脚本](../deploy/mongo-init.js) 仅适用于新空卷。创建 explorer 库的 readWrite 账号。运行时 API 通过文件读取连接串，不能同时提供明文变量。旧匿名卷必须先在隔离环境迁移、创建账号、验证鉴权后切换。改文件不会修改已存在的数据库用户。MongoDB 运行在单机内部网络，未来跨主机必须先增加数据库链路加密和网络隔离。

## 版本、交付与回滚

1. 在可信 CI 从同一 Git SHA 构建 Dockerfile 的 api、web 两个 target，标记不可覆盖的 SHA 标签，扫描基础镜像和依赖。使用 [ECR tag immutability](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html)。镜像发布与登录仓库需单独授权。
2. 发布清单记录 Git SHA、API_IMAGE、WEB_IMAGE、MONGO_IMAGE、REDIS_IMAGE 四个带 sha256 digest 的镜像引用，另记录配置版本、密钥版本、证书有效期和恢复点。模板要求显式镜像引用，发布审核须额外检查 digest。正式清单不得使用本地演练的浮动标签。
3. 发布前确认备份可恢复、磁盘余量、静态代理地址和证书可读。检查 compose config --quiet。先阻止新写入，核对 pending 和 retiring 状态，再使用同一项目名和卷切换成对镜像。检查 readiness、模拟订单、跨账号隔离和错误率后才允许流量。
4. 出现持续 503、认证错误上升或重复订单时先停止入口写流量，冻结有问题的版本并保留日志。仅在数据格式兼容时恢复上一组 digest 与相容配置，保留数据卷。旧版本会擦除 Guest 回执或忽略下架标志时不能直接回退，优先前向修复。必要时用独立新卷恢复已验证备份，核对差异和丢失写入，获得批准后再切换。不得直接覆盖当前业务卷或降级 MongoDB 主版本。

## 日志与告警

[可选 CloudWatch overlay](../compose.cloudwatch.yaml) 仅在已授权 EC2 上叠加，要求支持 !override 的 Compose 版本、PE_LOG_REGION、预建日志组 /product-explorer/api 和主机角色。默认本地配置使用轮转日志。非阻塞缓存满时可能丢日志。建议保留 14 天，绝不记录 Cookie、密码、JWT、请求体或查询参数。日志使用 requestId 关联。按真实 JSON 样本校验 [metric filter](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/MonitoringLogData.html)，Nest 请求字段位于 message.status 和 message.ms。

建议 [CloudWatch 告警](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/AlarmThatSendsEmail.html) 包括连续 2 次内部 readiness 失败、5 分钟 5xx ≥ 5、5 分钟 429 ≥ 20、连续 3 个窗口 P95 超过 1 秒、磁盘超过 80%、CPU credit 耗尽、24 小时无有效备份。主机磁盘与内部探针需要部署采集器和对应的限定权限。为心跳设置缺失数据告警，验证通知接收人与演练工单。409 需要结合版本冲突和订单去重结果分析，不能一律记作服务故障。

## 生产备份与恢复目标

本地 [合成演练](../scripts/verify-restore.sh) 不保存生产数据。候选目标为 RPO 24 小时、RTO 2 小时，需业务确认并实测。单机方案每天安排写入维护窗口，排空请求并停止所有写入方，使用独立 backup 角色执行 [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/)，校验归档和版本清单后恢复服务。无法暂停写入时应先评估副本集与支持一致性时间点的备份方案。

建议使用加密 EBS、S3 Block Public Access、SSE-KMS、版本控制和独立备份前缀，评估 [Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html) 与 30 天保留策略。上传身份限指定前缀写入，无删除权限。恢复身份仅在审批后获得读取、解密和空库恢复权限。按月异机恢复，先验证文档与索引摘要，再启动应用确认 pending 补写、取消状态、新购物车、回执和重试。记录实际恢复时长、可恢复时间点及差异。Redis 只重建目录。

## 月成本估算

假设 us-east-1、Linux 按需、730 小时、单机、1 个公网 IPv4，未计免费额度或税费。下表是规划示例，正式开通前需要重新核价。

| 项目 | 计算 | USD/月 |
| --- | --- | ---: |
| [EC2 t3.medium](https://aws.amazon.com/ec2/instance-types/t3/) | 730 × 0.0416 | 30.37 |
| [gp3](https://aws.amazon.com/ebs/pricing/) | 30 GB × 0.08 示例费率 | 2.40 |
| [公网 IPv4](https://aws.amazon.com/vpc/pricing/) | 730 × 0.005 | 3.65 |
| [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) | 2 个应用秘密 × 0.40 | 0.80 |
| 基础合计 | | 37.22 |

另预留每月 5–15 美元给 [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/)、镜像、备份、DNS 和少量流量，规划总额约 42–52 美元。预留额不是服务报价，未包含域名注册、突发 CPU 积分、额外密钥、NAT、负载均衡器或高可用副本。建议另设月预算告警，达到预算不会自动停止服务。

## 上线前必须验收

- [ ] 获得独立的 AWS 账号访问、费用及公开发布授权，确认区域、域名、预算负责人和应急联系人。
- [ ] 复核四个镜像 digest、漏洞扫描、最小权限、IMDS、网络规则和密钥轮换。确认只有 443 入站。
- [ ] 验证正式域名证书、代理来源、伪造转发头处理、客户端限流、内部健康探针及日志脱敏。
- [ ] 验证 MongoDB 匿名访问被拒、Redis 冷启动降级、断库阻断、跨设备结账、Guest 重放与订单归属。
- [ ] 从真实备份独立恢复并测量 RPO/RTO，演练告警与回滚。确认运行手册中的所有人员和批准步骤。
