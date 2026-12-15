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

`npm ci` 按 lockfile 重装依赖，后续正常启动只需第二行。等待 NestJS 启动后，打开 Vite 输出的实际地址。在另一个终端检查服务。

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

无外部配置时预期为 `ok / memory / off`。继续尝试 [REST 和 GraphQL 示例](API.md)。按 Ctrl+C 退出。Web 支持热更新，后端只在启动时编译，修改 server 或共享 schema 后要重启 API。

## 环境变量

默认内存模式无需配置。需要时以 [环境模板](../.env.example) 为参考，在根目录创建已忽略的 `.env`。只用测试账号。不要把任何密钥放入前端的 `VITE_*` 变量。

| 变量 | 读取位置和行为 |
| --- | --- |
| `JWT_SECRET` | 开发模式留空会生成临时密钥。显式提供时至少 32 字符，生产和 Compose 必填 |
| `ADMIN_EMAIL`、`ADMIN_PASSWORD` | 同时设置后启动 API，使用未注册邮箱和 10–128 位独立密码。已有账号不会被提权或重设密码 |
| `MONGO_URL` | 直接运行 API 时指定包含库名的连接地址。配置后连接失败会阻止启动 |
| `REDIS_URL` | 可选缓存。Compose 已配置内部数据库与缓存地址，无需在宿主机另开端口 |
| `HOST`、`PORT` | NestJS 默认监听 127.0.0.1:3000 |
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
| 首页出现加载失败 | 先访问对应后端的 /api/health，再检查 Vite 代理端口 |
| 后端修改没生效 | npm 模式重新编译并启动 API，Compose 模式重新构建对应镜像 |
| 登录后没有 Admin | 核对邮箱是否已作为 customer 注册，以及当前连接的数据库 |
| 测试与本地商品不一致 | 检查测试使用的独立种子和用户数据，避免在演示库上重放故障注入 |

[首页 E2E](../e2e/showcase.spec.ts) 检查 320、375、768、1024px 横向溢出。需要更新 README 截图时，在当前 PowerShell 设置 `$env:CAPTURE_DEMO='1'` 后执行 E2E，完成后清除该变量。检查截图内容再提交。
