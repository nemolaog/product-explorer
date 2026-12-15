# 部署与平台验证

## 本地全栈环境

本机已安装 G 盘 WSL2 Docker Engine，优先按 [Windows 联调步骤](WINDOWS.md) 运行。以下为其他 Docker Compose 环境的通用步骤。仓库根目录的 .env 填入 JWT_SECRET。可用以下命令生成随机值，仅保存在本机。可选管理员配置见 [开发指南](DEVELOPMENT.md)。

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
docker compose config --quiet
docker compose up --build --wait
Invoke-RestMethod http://127.0.0.1:8080/api/health
docker compose logs --tail 50 api
docker compose down
```

健康响应应包含 status=ok、storage=mongo、cache=redis。Web 通过 Nginx 在 127.0.0.1:8080 提供 SPA 和 /api 反向代理。数据库与缓存只在 Compose 网络内开放。MongoDB 使用命名卷，普通 down 保留数据。不要对有用数据使用删除卷选项。

首次演示检查种子、账号、购物车、收藏、订单和管理员更新。重启 API 后重新登录，核对订单仍在。缓存预热后修改价格，确认列表失效并刷新。停止 Redis 检查 API 是否回退，恢复后 API 自动重连并清理可能过期的目录快照。上述核心检查已在独立的 explorercheck 栈执行。

## CI 和交付

.github/workflows/ci.yml 在 push 和 PR 时安装、检查、构建、运行浏览器测试与依赖审计，启动临时 Compose 栈检查 MongoDB、Redis 和商品接口，并上传 dist。mobile.yml 在相应 PR 或手动触发时编译原生端并执行单元测试。工作流尚未在 GitHub 运行。当前交付范围止于构建产物和临时环境。

面向公网前需要部署目标、域名、TLS、受控密钥注入、数据库账号与备份、恢复演练、可信代理及按客户端限流、日志留存和告警。当前 Nginx 后的 API 使用共享 IP 限流。不要直接将本地 Compose 暴露到公网。回滚应使用上次验证的镜像和兼容数据版本。暂不引入 Kubernetes。

## Android

1. 准备 JDK 17、Android SDK 35、Gradle 8.11.1。在 mobile/android 执行 gradle testDebugUnitTest assembleDebug。可用 Android Studio 打开目录。未提交 Gradle wrapper。
2. 用 Web 注册测试账号。启动本地 API，模拟器通过 10.0.2.2:3000 访问宿主机。仅 debug Manifest 允许明文 HTTP。发布前将 BuildConfig.API_URL 改为 HTTPS。
3. 验证分页、详情、登录、收藏、数量加减、退出。通过 Web 重新登录核对共享 basket。Android 通过 GET basket/products 显示商品名和单价。

## iOS

1. 在 macOS 安装 Xcode、iOS 17 或更高版本 Simulator 与 XcodeGen。进入 mobile/ios，执行 xcodegen generate 后打开 Explorer.xcodeproj。选择 Explorer scheme 并使用模拟器执行 Product > Test。
2. API 运行在同一台 Mac 的 localhost:3000。模拟器若无法访问 IPv4 本地服务，检查 localhost 解析和 App Transport Security 设置。真机需改为可访问的 HTTPS 服务，并配置签名。
3. 重复 Android 的核心流程，检查网络失败、空列表和退出后的隐私隔离。测试源文件位于 Tests/BasketTests.swift。未在 Windows 编译 SwiftUI。
