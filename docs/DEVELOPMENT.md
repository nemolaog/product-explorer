# 开发指南

从仓库根目录执行以下命令。推荐 Node.js 24 和 npm，与 [CI](../.github/workflows/ci.yml) 对齐。Windows PowerShell 可使用 `npm.cmd`，其他平台使用 `npm`。

## 选择环境

| 用途 | 启动入口 | Web / API | 数据寿命 |
| --- | --- | --- | --- |
| 前端开发、快速试用 | 下方 npm 流程 | Vite 默认 5173，NestJS 默认 3000 | 默认内存，重启 API 重置 |
| 本地全栈演示 | [通用 Docker Compose](DEPLOYMENT.md) | 127.0.0.1:8080，API 走同源 /api | MongoDB 命名卷保留 |
| 已配置的 G 盘电脑 | [Windows 联调](WINDOWS.md) | 同样使用 8080 | 独立 explorercheck 卷 |
| Web E2E | npm run e2e | 5181 和 3011 | 测试进程内存，独立于演示栈 |

两套 Compose 流程都占用 8080，选择其中一种。用户、订单和商品取决于连接的后端。游客购物数据还受浏览器 origin 隔离，换端口或在 localhost 与 127.0.0.1 之间切换都可能看到不同内容。

## 首次运行

```powershell
npm.cmd ci
npm.cmd run dev
```

`npm ci` 按 lockfile 重装依赖，后续正常启动只需第二行。Vite 输出地址后即可打开。若 NestJS 还在编译，商品区域会显示 Loading… 并自动重试。在另一个终端检查服务。

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

无外部配置时预期为 `ok / memory / off`。继续尝试 [REST 和 GraphQL 示例](API.md)。按 Ctrl+C 退出。Web 支持热更新，后端只在启动时编译，修改 server 或共享 schema 后要重启 API。

## 环境变量

development / test 不设 MONGO_URL 可使用内存。production 必须配置 JWT_SECRET 和带数据库名的 MONGO_URL。两者分别可用同名加 _FILE 的文件入口替代，不能同时提供两个来源。需要时以 [环境模板](../.env.example) 为参考，在根目录创建已忽略的 `.env`。只用测试账号。不要把任何密钥放入前端的 `VITE_*` 变量。

| 变量 | 读取位置和行为 |
| --- | --- |
| `JWT_SECRET` | 开发模式留空会生成临时密钥。显式提供时至少 32 字符，生产和 Compose 必填 |
| `ADMIN_EMAIL`、`ADMIN_PASSWORD` | 同时设置后启动 API，使用未注册邮箱和 10–128 位独立密码。已有账号不会被提权或重设密码 |
| `MONGO_URL` | 直接运行 API 时指定包含库名的连接地址。配置后连接失败会阻止启动 |
| `REDIS_URL` | 可选缓存。Compose 已配置内部数据库与缓存地址，无需在宿主机另开端口 |
| `HOST`、`PORT` | NestJS 默认监听 127.0.0.1:3000 |
| `TRUSTED_PROXY` | 默认不信任代理。显式配置只能是单个代理 IP。EC2 模板必须设置，且 MongoDB URI 必须包含账号及密码 |
| `API_PORT` | Vite 配置从进程环境读取。更换 API 端口时在启动终端同时设置 `$env:PORT='3100'` 和 `$env:API_PORT='3100'` |

用管理员邮箱在 `/account` 登录后进入 `/admin`。使用新邮箱注册只能得到 customer 角色。JWT 有效期一小时，网页刷新后需要重新登录。登录时同一商品的游客数量与账号数量取较大值，收藏合并去重。

## 检查与构建

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
npm.cmd audit
```

- **类型和静态检查**覆盖 Web、NestJS、TS/TSX 测试及 Vite 配置。ESLint 与 TypeScript 的职责不同，分别执行。
- **Vitest** 先编译后端，测试纯函数、组件渲染和临时 HTTP 服务。测试不依赖演示数据库。
- **Playwright** 直接运行已编译的 API。单独执行前先运行 `npm run build:api`。Windows 使用 Edge，Linux 使用 `npx playwright install --with-deps chromium` 安装浏览器。若出现 `vite:command-lock`，停止该检出目录中自己启动的 Vite 后再测。
- **构建输出**为 `dist/` 和 `.server/`。分别在两个终端执行 `npm start` 和 `npm run preview` 可预览构建。前者直接运行编译文件，不自动加载 `.env`。需要加载时使用 `node --env-file-if-exists=.env .server/server/main.js`。

## 故障定位

| 现象 | 第一项检查 |
| --- | --- |
| 首页出现加载失败 | 自动重试耗尽后访问对应后端的 /api/health，再检查 Vite 代理端口 |
| 后端修改没生效 | npm 模式重新编译并启动 API，Compose 模式重新构建对应镜像 |
| 登录后没有 Admin | 核对邮箱是否已作为 customer 注册，以及当前连接的数据库 |
| 测试与本地商品不一致 | 检查测试使用的独立种子和用户数据，避免在演示库上重放故障注入 |

[首页 E2E](../e2e/showcase.spec.ts) 检查 320、375、768、1024px 横向溢出。需要更新 README 截图时，在当前 PowerShell 设置 `$env:CAPTURE_DEMO='1'` 后执行 E2E，完成后清除该变量。检查截图内容再提交。

## 第三轮回归

- `npm run e2e` 顺序启动常规组和 lifecycle.spec.ts 组，各用独立的临时内存 API，使认证请求不共用限流计数。不要同时启动两组或单次用 Playwright 裸跑所有文件。只跑认证组可使用 `npx playwright test lifecycle.spec.ts`。先构建 API。
- `tests/runtime.test.mjs` 使用合成变量启动生产子进程，缺失连接配置必须在监听前退出。交易回归通过 Identity 创建测试夹具，登录、注册和鉴权行为另有 HTTP 测试。
- 在独立 Linux Docker 主机的仓库根运行 `bash scripts/verify-production.sh`。依赖 Bash、OpenSSL、curl、Docker Compose 和空闲的 127.0.0.1:18443。脚本生成临时密钥、证书及专属命名卷，退出时只清理本轮随机项目和临时文件。CloudWatch overlay 仅做 config 校验。不得在真实业务 Compose 项目中执行。
- 旧版 Guest 缓存缺少 UUID 时不会自动重放。回执超出 32 个版本时，在账户订单、购物车、收藏中复核并手动添加需要的商品。

## 购物车与收藏回归

1. 运行 `npm test` 检查三方合并、同版本并发请求、用户隔离与过期结账。运行 `npm run e2e`，其中 basket.spec.ts 会拦截一次写入，模拟另一端加购，再验证 Retry sync 和窗口焦点刷新。
2. 按 [Windows 指南](WINDOWS.md) 构建最新 Web、API 和 APK。等四个容器健康后运行 `.\scripts\stack.ps1 verify`。脚本会重启服务，结束后再执行 `node scripts/cross-platform.mjs`。
3. 手动检查时，两端登录同一测试账号。Android 加一件，Web 在未刷新的情况下取消收藏。检查数量与收藏都同步。再让 Android 改量，Web 用旧状态删除同一行，确认出现冲突提示且数量采用最新值。

Web 显示 Sync interrupted 时保持页面打开并点击 Retry sync。同步中或失败时暂停结账。首次合并失败后，在同一标签页刷新并登录原账号即可恢复游客贡献。普通账号编辑仍在内存中。Android 网络失败后先 Refresh 再决定是否重做。协议与升级要求见 [API](API.md)。

## 交易回归

- `npm test` 在内存 API 中注入计价期间的写入、订单插入前失败和插入确认丢失。模拟故障会产生预期的 HTTP 500 日志，测试随后断言数据恢复和订单唯一性。
- `npm run build` 后执行 `npm run e2e`。checkout.spec.ts 使用临时账号和商品，验证 Guest 账号隔离、下架移除、结账响应丢失、快照失败重试和另一设备写入。
- 仅在隔离的 explorercheck 上运行 `.\scripts\stack.ps1 verify`。先等待 API、MongoDB 和 Redis 健康。脚本对本轮随机账号模拟已消费但尚未写入 orders 的状态，重启后在首次购物请求前核对数据库，再重放原请求。脚本会停启服务并保留测试记录，禁止指向业务库。
- 故障排查时先恢复数据库可写状态，再用原账号读取购物车和订单。不要手动清空 pending 或对新版本补发旧的清空请求。
- `verify-compose.sh` 最后在 API 容器内通过 stdin 执行 `scripts/verify-checkout.mjs`。它从已编译的服务启动第二个进程并监听随机回环端口。测试需要与主进程共享 JWT 配置和同一个隔离 MongoDB。成功时输出 `PASS two API processes`，结束时关闭第二个 NestJS 实例。

## 多标签页、冷恢复和持续并发

`npm run e2e` 的 checkout.spec.ts 使用同一 Edge context 的三个标签页，覆盖游客并发加购、登录认领、同账号编辑与订单状态、另一账号隔离。登录仅对当前标签页有效。

本机专用 ExplorerDocker 环境先用 `.\scripts\stack.ps1 up` 构建最新镜像。另开终端，逐项运行下列命令。测试结束后按需执行 down，保留命名卷。

```powershell
.\scripts\stack.ps1 restore
.\scripts\stack.ps1 stress
.\scripts\stack.ps1 down
```

restore 仅演练合成数据。scripts/verify-restore.sh 在 explorercheck_default 网络启动未发布端口的临时 MongoDB 8。源应用退出后停止写入，用 mongodump 导出 gzip 归档，停止源容器，再新建独立空库。校验归档 SHA-256 后用 mongorestore 恢复。先比较按 ID 排序的文档与索引摘要，再启动应用验证读取和写入。临时目录权限受 umask 077 限制，退出时清理归档和容器。此命令不会为现有业务卷创建可留存备份。

stress 使用隔离库中的随机演示账号，保留测试订单。每轮先发 4 个并发结账请求，再让结账与购物车修改竞争，最后检查重试结果、版本、两端明细和订单全集。32 轮之间等待 3.2 秒，保持 API 限流。统计不含登录和初始化，耗时包含轮间等待，延迟分位数只统计发出请求到解析响应。若刚运行其他负载测试，等本轮 60 秒限流窗口结束再执行。
