# Windows · Docker 与 Android 联调

本页仅适用于已经配置好的开发机。新检出项目可先用 [Node.js](DEVELOPMENT.md) 或 [通用 Docker Compose](DEPLOYMENT.md)。仓库不包含 WSL 发行版、工具安装包、密钥或模拟设备。

在仓库根目录打开 PowerShell。工具位于 G:\Development\ExplorerTools，WSL 发行版名为 ExplorerDocker，Docker 数据、镜像和 MongoDB 命名卷位于该目录的 WSL 虚拟磁盘。原系统 Java 与全局 PATH 未被替换。

## 环境预检

```powershell
wsl.exe --list --verbose
wsl.exe -d ExplorerDocker -u root -- docker compose version
. .\scripts\android-env.ps1
java -version
gradle.bat --version
```

只运行 Web 时可跳过 Android 环境和 Java 检查。`android-env.ps1` 依赖特定的 JDK 和 Gradle 目录名，更换安装版本后先检查脚本路径。

## 1. 启动隔离演示栈

```powershell
.\scripts\stack.ps1 up
```

保持该终端打开。WSL 可能在最后一个前台进程退出后回收实例，脚本用日志跟随保持运行。在新终端点击 [本机商店](http://127.0.0.1:8080)，或执行以下检查。

```powershell
.\scripts\stack.ps1 status
Invoke-RestMethod http://127.0.0.1:8080/api/health
```

此脚本只操作 explorercheck 项目，调用 WSL 内的 Docker Engine 和 Compose，无需 Docker Desktop。API 与数据库均未直接暴露到主机。项目测试密钥与管理员配置保存在该发行版的 /root/explorer-check.env，权限限制为 root。不要把内容复制到 Git、截图或日志。该文件在全新机器上需另行创建，或使用 [通用 Compose 指南](DEPLOYMENT.md)。

**持久化测试会停启隔离项目内的服务。** 避免与浏览器或设备联调同时执行。每次创建一个临时账号和模拟订单，保留在测试卷以供复查。商品探针成功后移除。

```powershell
.\scripts\stack.ps1 verify
```

脚本检查 MongoDB 索引、商品缓存及 TTL，重启 API 和 MongoDB 后重新登录，核对购物车、收藏、商品及订单。停止 Redis 后更改价格并查询，再启动 Redis，核对新价格和删除商品后的缓存失效。预期依次输出 PASS write、read、degraded、restored。

## 2. 打开 Android 环境

以下配置只对当前终端生效。已安装 Temurin 17、Gradle 8.11.1、SDK 35、Build Tools 35.0.0、platform-tools、Emulator 和默认 x86_64 API 35 系统镜像。

```powershell
. .\scripts\android-env.ps1
emulator.exe -list-avds
adb.exe devices
```

如果 emulator-5580 未运行，用下面的命令启动可见模拟器。保持窗口打开，在另一个 PowerShell 终端重新加载 android-env.ps1。避免重复启动同一个 AVD。

```powershell
emulator.exe -avd Explorer35 -port 5580 -no-snapshot
```

## 3. 构建并安装

```powershell
. .\scripts\android-env.ps1
Push-Location mobile\android
gradle.bat "-PexplorerApi=http://127.0.0.1:8080/api/" testDebugUnitTest assembleDebug lintDebug
Pop-Location
adb.exe -s emulator-5580 reverse tcp:8080 tcp:8080
adb.exe -s emulator-5580 install -r mobile\android\app\build\outputs\apk\debug\app-debug.apk
adb.exe -s emulator-5580 shell am start -n dev.explorer/.MainActivity
```

ADB reverse 将模拟器的 127.0.0.1:8080 映射到 Windows 回环地址。设备重启后需重设。未设置 explorerApi 时 Debug 默认使用 10.0.2.2:3000，面向 npm run dev 的内存 API。明文 HTTP 仅供 Debug。本机 Compose 开发包不能作为公网安装包分发。

## 4. 双向回归

首次检出先在仓库根目录执行 `npm.cmd ci`。确保 Edge、Node、npm 依赖、专用模拟器及 Compose 栈均可用。脚本固定访问 `emulator-5580`、`dev.explorer` 和 `127.0.0.1:8080`，请勿指向个人设备。脚本会重启模拟器中的 dev.explorer 应用并生成随机测试账号，不使用真实账号。测试依赖默认种子商品、英文控件和模拟器默认键盘。

```powershell
node scripts/cross-platform.mjs
```

脚本先用 Web 注册、收藏和加购，再让 Android 搜索商品、查看属性和推荐、登录并改量。保持另一端旧状态，交替提交收藏与数量操作，检查独立编辑自动合并、删除与改量冲突提示、手动刷新和重新登录。两个客户端都应使用刚构建的版本。运行期间不要手动操作模拟器或测试窗口，以免触发额外刷新。需要截图时仅在测试终端设置 CAPTURE_DEMO=1，截图写入 docs/images。

结束后可用 adb.exe -s emulator-5580 emu kill 关闭专用模拟器。使用 .\scripts\stack.ps1 down 停止容器并保留卷。不要使用删除卷参数。
