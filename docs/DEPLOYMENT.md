# 部署与平台验证

[EC2 生产模板与成本估算](AWS.md) 独立于以下本地开发配置。未授权或执行云端部署。

## 通用 Docker Compose

前提为已启动的 Docker Engine、Compose v2 和 Linux 容器支持。使用已配置的 G 盘 WSL2 环境时，直接按 [Windows 联调步骤](WINDOWS.md) 操作。两者共享宿主机端口 8080。

以下命令适用于安装了 Node.js 的 PowerShell。没有 Node.js 时可用密码管理器生成随机密钥，填入根目录的 `.env`，跳过第一行。使用 Bash 见 [README](../README.md)。

```powershell
if (!$env:JWT_SECRET -and !(Test-Path .env)) { $env:JWT_SECRET = node -e "console.log(require('crypto').randomBytes(48).toString('hex'))" }
docker compose config --quiet
docker compose up --build --wait
docker compose ps
Invoke-RestMethod http://127.0.0.1:8080/api/health
```

若已有 `.env`，先确认其中设置了至少 32 字符的 `JWT_SECRET`。当前终端中的环境变量优先于文件。随机密钥只在当前终端生效，换密钥后旧 JWT 失效。可选的 [管理员配置](DEVELOPMENT.md) 必须在 API 首次创建该账号前提供。

打开 [商店](http://127.0.0.1:8080) 或 [Swagger](http://127.0.0.1:8080/api/docs)。健康状态预期为 `ok / mongo / redis`。缓存异步连接，初次请求可能显示 `off`。若持续异常，执行 `docker compose logs --tail 50 api mongo redis`，分享日志前检查敏感信息。

| 服务 | 入口 | 状态 |
| --- | --- | --- |
| web | 127.0.0.1:8080 | Nginx 提供静态文件、SPA 路由回退和 /api 代理 |
| api | 内部 3000 | Node 24 执行编译后的 NestJS，必须等待 MongoDB 健康，Redis 可离线 |
| mongo | 内部 27017 | explorer 数据库使用 catalog 命名卷，首次初始化写入种子 |
| redis | 内部 6379 | 可重建的目录缓存，无持久化承诺 |

完成演示后在同一终端执行 `docker compose down`。保留命名卷即可复用账号、订单和商品。不要附加会移除卷的选项。

## 故障恢复验收

[验证脚本](../scripts/verify-compose.sh) 会停启 API、MongoDB 和 Redis，并产生测试记录。仅在隔离的 `explorercheck` 项目执行。它依赖已配置的管理员账号、原始商品 1、Bash 和 OpenSSL。不要把现有业务库接入此测试。

- 本机专用环境使用 [stack.ps1 verify](WINDOWS.md)。
- 其他环境参照 [CI 的 Verify Compose services 步骤](../.github/workflows/ci.yml) 在独立环境启动全新项目。先设置项目名、随机签名密钥和测试管理员，再运行 `bash scripts/verify-compose.sh`。
- 检查 MongoDB 停止时 live 仍可用、ready 和业务流量被拒绝，再验证 Redis 离线冷启动。预期依次通过 `write`、`read`、`degraded`、`restored`。如果中途失败，检查 `docker compose ps` 与 API 日志。脚本退出时会尝试启动依赖服务。

另运行 `bash scripts/verify-restore.sh`。脚本在一次性合成源库中准备待补写、已插入但标记未清、已取消且保留旧标记、下单后新增购物车四个账号。对空库恢复后，先比对摘要，再核对启动补写、取消状态、重复重放和后续写入。该脚本已接入 CI，只有本地执行证据。演练不备份真实业务卷，也不提供生产可用恢复点。

## CI 和交付

[Web 工作流](../.github/workflows/ci.yml) 在 push 和 PR 时执行检查、测试、构建、依赖审计与容器恢复验证，并上传前端 dist。提交 369c0fe 的 [Verify and package](https://github.com/nemolaog/product-explorer/actions/runs/49426983908) 已通过。上传的静态产物需要单独配置 API 服务。

[原生工作流](../.github/workflows/mobile.yml) 由手动操作或修改指定路径的 PR 触发。Web 工作流通过不能证明原生端已通过远程验证。

面向公网前需要部署目标、域名、TLS、受控密钥注入、数据库账号与备份、恢复演练、可信代理及按客户端限流、日志留存和告警。本地开发 Nginx 后的 API 使用共享 IP 限流。独立生产模板只信任固定代理。不要直接将本地 Compose 暴露到公网。回滚应使用上次验证的镜像和兼容数据版本。暂不引入 Kubernetes。

## Android

1. 准备 JDK 17、Android SDK 35、Gradle 8.11.1。在 mobile/android 执行 gradle testDebugUnitTest assembleDebug。可用 Android Studio 打开目录。未提交 Gradle wrapper。
2. 用 Web 注册测试账号。启动本地 API，模拟器通过 10.0.2.2:3000 访问宿主机。仅 debug Manifest 允许明文 HTTP。发布前将 BuildConfig.API_URL 改为 HTTPS。
3. 验证分页、详情、登录、收藏、数量加减、退出。通过 Web 重新登录核对共享 basket。Android 通过 GET basket/snapshot 取回商品并计算小计。与 Compose 联调时需另选 API 地址，见 [ADB 配置](WINDOWS.md)。

## iOS

1. 在 macOS 安装 Xcode、iOS 17 或更高版本 Simulator 与 XcodeGen。进入 mobile/ios，执行 xcodegen generate 后打开 Explorer.xcodeproj。选择 Explorer scheme 并使用模拟器执行 Product > Test。
2. API 运行在同一台 Mac 的 localhost:3000。模拟器若无法访问 IPv4 本地服务，检查 localhost 解析和 App Transport Security 设置。真机需改为可访问的 HTTPS 服务，并配置签名。
3. 重复 Android 的核心流程，检查网络失败、空列表和退出后的隐私隔离。测试源文件位于 Tests/BasketTests.swift。未在 Windows 编译 SwiftUI。
