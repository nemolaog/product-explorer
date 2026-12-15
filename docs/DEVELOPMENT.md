# 开发指南

## Windows 已配置的全栈环境

本机 G 盘的 Docker、WSL、Android SDK 和模拟器操作见 [Windows 联调](WINDOWS.md)。本机验证栈使用 8080 端口，与下方内存模式相互独立。请勿混用账号。

## 环境与启动

建议 Node 24、npm。Windows 本次使用 Node 25.2.1、npm 11.6.2。PowerShell 从仓库根目录执行。

```powershell
npm.cmd ci
npm.cmd run dev
```

dev 通过 concurrently 同时运行 Vite 和 NestJS。Web 端口 5173，API 默认 127.0.0.1:3000。Vite 将 /api 代理给后端。API 先编译到 .server，等待启动完成再打开页面。修改 server 或共享 schema 后重启 dev。也可分别运行 npm run api 与 npm run web。改后端 PORT 时给 Vite 进程设置相同的 API_PORT。

无需数据库即可演示。内存模式每次启动重置数据。初始数据来自 src/data/products.ts 的 20 个商品。外部服务见 [部署指南](DEPLOYMENT.md)。

## 身份与配置

- 没有默认管理员。需要演示后台时，创建未跟踪的 .env，填写 ADMIN_EMAIL 和 ADMIN_PASSWORD，密码为 10–128 个字符。只使用测试邮箱和独立随机密码，不得复用真实账号凭据。首次启动时创建，已存在的账号不会自动提升权限或重设密码。
- JWT_SECRET 未设置时开发进程随机生成密钥。生产必须设置至少 32 个字符。不要使用 VITE_ 前缀。JWT 有效一小时，仅保存在内存，刷新后需重新登录。
- 用户通过 /account 注册和登录。游客收藏与购物车存在当前 origin 的 localStorage。登录合并时同一商品取较大数量。退出会清空当前 UI 并保留服务器数据。不同浏览器并发编辑采用最后一次写入。
- OpenAPI JSON 位于 /api/docs-json，Swagger UI 位于 /api/docs。GraphQL 请求发送到 /api/graphql，返回数据需同时检查 errors。

## 质量检查

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
npm.cmd audit
```

- typecheck 覆盖 Web、测试 TS/TSX、NestJS 和 Vite 配置。eslint.config.js 现已覆盖 TS/TSX。Vitest 使用独立内存存储、临时端口及随机测试密钥。API 测试直接调用编译后的 NestJS。
- E2E 需要先构建 API。使用 Playwright 在 3011 和 5181 启动隔离服务，Windows 使用 Edge。失败上下文保存在 test-results。不要提交测试日志或凭据。
- 生产构建输出 dist 和 .server。npm start 启动已编译 API，直接运行时需通过环境注入配置。npm run preview 仅用于前端预览，后端需单独启动。

## 回归重点

确认 /products/999 和 /products/abc 可返回列表。搜索 wireless 并按升序应为 17、5、1。商品 1 两件和商品 2 一件应为 $309.97。检查无结果、断网重试、收藏移除最后一件、键盘导航、窄屏和减少动态效果。登录后验证评价、订单取消及账号隔离。管理员应能创建、编辑和删除商品，普通用户直接请求写接口应收到 403。

更多记录见 [进度](PROGRESS.md) 和 [学习笔记](LEARNING.md)。

首页布局回归见 e2e/showcase.spec.ts，覆盖 320、375、768、1024px 无横向溢出以及 1360px 截图。
