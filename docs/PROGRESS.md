# 开发进度 · 2026-12-14

## 本轮交付

本机 G 盘已安装所需工具。详细启动、验证及停止步骤见 [Windows 联调指南](WINDOWS.md)。当前演示入口为 [http://127.0.0.1:8080](http://127.0.0.1:8080)。应用通过 Nginx 使用同源 NestJS API。未向公网发布，未 commit 或 push。

| 范围 | 实测结果 |
| --- | --- |
| 容器 | 独立 Ubuntu 24.04 WSL2 发行版 ExplorerDocker，Docker Engine 29.1.3，Compose 2.40.3。构建并运行 Nginx、API、MongoDB 8、Redis 7 |
| MongoDB | 验证 3 个业务索引。重启 MongoDB 与 API 后重新登录，核对商品、收藏、购物车及模拟订单和成交金额 |
| Redis | 验证商品缓存内容、TTL、写入后失效。停机时从 MongoDB 读写，恢复后 API 自动重连，核对最新价格 |
| Web 和 API | TypeScript、ESLint、生产构建通过。Vitest 5/5，Edge Playwright 5/5。npm audit 0 vulnerabilities |
| Android | Temurin 17、Gradle 8.11.1、SDK 35。assembleDebug 成功，3/3 单测通过，lintDebug 0 错误、5 条依赖更新提示 |
| 跨端 | 专用 API 35 x86_64 模拟器 Explorer35，启用 WHPX。Edge 与模拟器通过同一个 Compose 后端完成双向流程 |
| CI | 增加 Compose 故障恢复和 Android Lint 步骤。尚未在 GitHub Actions 远程执行 |

## 测试证据

- scripts/verify-compose.sh 依次通过 write、read、degraded、restored 四阶段。测试只允许在 explorercheck 项目执行。脚本会停启服务并保留测试账号和模拟订单。MongoDB 命名卷保留。Redis 为可重建缓存，无持久化保证。
- scripts/cross-platform.mjs 通过 Edge 注册并收藏、加购。Android 搜索 Headphones，查看属性和推荐，登录后恢复商品。单价 $89.99，增加至两件后小计 $179.98。Android 取消收藏，Web 重新登录确认数量和收藏状态。Web 删除商品，Android Refresh 后显示空购物车。见 [模拟器截图](images/android-basket.png)。
- 最后一次跨端回归后仅调整旧 API 备份配置，重新运行 Gradle 构建、单测、Lint 和 APK 启动检查。最终 APK 位于 mobile/android/app/build/outputs/apk/debug/app-debug.apk，构建产物已忽略。该包指向 127.0.0.1:8080/api/，需 adb reverse。
- 联调后关闭无头模拟器并保留 AVD。WSL 用 docker wait 维持本机演示，直到 web 容器停止。重启电脑后需手动启动。停止命令为 .\scripts\stack.ps1 down。

## 仍需推进

1. **跨设备写入一致性**。Android 写入前检查远端状态，Web 需重新登录恢复其他设备的状态。建议给 basket 增加版本号和原子条件写入，并测试并发冲突。
2. Android 实机与低版本兼容性、无障碍、空数据及断网恢复。当前验证限 API 35 模拟器和 Debug 构建，账号通过 Web 注册。
3. 数据库备份及冷恢复演练。公开部署前仍需 TLS、权限、密钥、可信代理限流、日志留存、告警与发布授权。当前数据与测试账号仅供隔离演示。
4. iOS 按用户指示暂缓。保留原 SwiftUI 和 XCTest 源码，未编译。Kubernetes 继续暂缓。

已有功能与技术取舍见 [架构](ARCHITECTURE.md)、[决策](DECISIONS.md)、[学习笔记](LEARNING.md) 和 [路线图](ROADMAP.md)。

## 首页样式统一

欢迎区采用 Product Explorer 品牌和深青色主题，保留分类、精选及最近浏览。本轮临时使用 Vite preview 验证生产构建，Edge 5/5 通过。
