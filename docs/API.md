# API 实操

以下示例使用 PowerShell，在同一终端按顺序运行。先按 [开发指南](DEVELOPMENT.md) 启动应用。示例默认访问内存环境，使用 Compose 时把第一行改成 `$api = 'http://127.0.0.1:8080/api'`。完整路由见 [架构](ARCHITECTURE.md)，运行时契约见 `/api/docs-json`。

## 只读检查

```powershell
$api = 'http://127.0.0.1:3000/api'
Invoke-RestMethod "$api/health/live"
Invoke-RestMethod "$api/health/ready"
$page = Invoke-RestMethod "$api/products?q=wireless&category=Electronics&sort=price-low-high&page=1&limit=8"
$page.items | Select-Object id, title, price
$detail = Invoke-RestMethod "$api/products/1"
$detail.product.attributes
$detail.recommendations | Select-Object id, title
```

默认种子下，搜索结果依次为 17、5、1。商品 1 的第一项推荐为 3。列表支持 `q`、`category`、`sort`、`page` 和 `limit`，多余字段会被拒绝。排序值为 `default`、`price-low-high`、`price-high-low`。每页 1–50 件，默认 8 件。页码从 1 开始，超出结果范围会返回最后一页。

### GraphQL

```powershell
$body = @{ query = '{ product(id: 1) { title kind attributes { name value } related } }' } | ConvertTo-Json
$result = Invoke-RestMethod "$api/graphql" -Method Post -ContentType 'application/json' -Body $body
if ($result.errors) { throw $result.errors[0].message }
$result.data.product
```

`related` 是管理员设置的商品 ID。REST 详情的 `recommendations` 则包含显式关系和同类补充结果。GraphQL 仅提供商品查询，修改商品走 REST。

## 写入演示

此段创建独立测试账号、购物车、收藏和一笔模拟订单，并将订单取消。MongoDB 环境会保留记录。不要在共享生产环境执行，也不要在日志或截图中展示令牌。

```powershell
$json = 'application/json'
$user = @{
  name = 'API demo'
  email = "$([guid]::NewGuid())@example.test"
  password = [guid]::NewGuid().ToString()
}
$session = Invoke-RestMethod "$api/register" -Method Post -ContentType $json -Body ($user | ConvertTo-Json)
$auth = @{ Authorization = "Bearer $($session.token)" }
$lines = @(@{ id = 1; quantity = 2 })
$snapshot = Invoke-RestMethod "$api/basket/snapshot" -Headers $auth
$basket = @{ version = $snapshot.basket.version; cart = $lines; favorites = @(1, 3) } | ConvertTo-Json -Depth 5
$saved = Invoke-RestMethod "$api/basket" -Method Put -Headers $auth -ContentType $json -Body $basket
$payload = @{ basketVersion = $saved.version; cart = $lines; requestId = [guid]::NewGuid().ToString() } | ConvertTo-Json -Depth 5
$order = Invoke-RestMethod "$api/orders" -Method Post -Headers $auth -ContentType $json -Body $payload
$order | Select-Object id, status, totalCents
Invoke-RestMethod "$api/orders/$($order.id)/cancel" -Method Put -Headers $auth
```

示例使用新账号。`GET /api/basket/snapshot` 返回 `{ basket, products }`，其中 basket 含 version、cart、favorites。已有账号应保留未编辑的条目。`PUT /api/basket` 要求完整内容和读取时的非负整数 version，缺失返回 400。成功返回新 basket，版本加一。遇到 409 时重新获取快照，比较原始、目标和最新状态，只重放仍适用的修改。直接替换版本号重发旧内容会丢失其他设备的编辑。

种子商品 1 的单价为 8,999 美分，两件合计 `17998`。取消后状态为 `cancelled`。取消不回填购物车。

### 认证、合并回执与下架

- Web 在提交认证表单时创建操作代次。切换表单、提交新认证和登出都会废弃旧响应。认证返回后还须读取购物数据，只有最新代次能建立会话。
- `GET /api/basket/snapshot` 另返回当前账号的 `receipts`，最多 32 个已接收的游客合并 UUID。常规 PUT 及 Android 不必传 merge。Web 首次合并在原请求体中增加 `"merge":{"id":"<UUID>","origin":0}`。origin 是开始合并时的实际版本。重复 ID、过期操作或版本不匹配返回 409，客户端重新读取快照判定。不要通过生成新 ID 强制重放。
- 已有回执表示该操作曾成功，即使最新列表为空也不能恢复其内容。无回执且版本差为 0 至 31 时可重试同一操作。超过窗口、版本倒退或旧格式无操作标识时停止自动合并，复核后手动添加。服务端只保留最近 32 次成功合并的 ID，无时间 TTL。
- 商品在下架处理中停止接受新的计价读取。下架完成前更新包含该商品的购物车版本。旧结账会遇到 409 或商品缺失 400。新版本仍列出不可用 ID，供用户删除。

### POST /api/orders

- 必填 `requestId`（UUID）、`basketVersion`（非负整数）和 `cart`（完整非空明细）。缺版本、重复商品、额外价格字段或商品已下架返回 400。旧客户端必须更新。不得只提交当前仍能显示的商品。
- 对新请求，版本和每个商品的数量都须与账号购物车相同。成功返回 201 和订单。服务端已消费该版本，保留收藏并将版本加一。客户端随后 GET 最新快照，不能再 PUT 空购物车。
- 幂等范围为已认证账号和 UUID。比较版本及按商品 ID 匹配的数量，忽略行顺序。相同内容重试返回同一订单及当前状态，包括取消状态。复用 UUID 改版本或数量返回 409。另一账号不能读取原订单。历史订单缺少版本时仍能查询和取消，无法证明旧请求等价时拒绝重放。
- 超时或 5xx 可能发生在消费之后。保留原请求体和 UUID 重试，或查订单与购物车。收到版本冲突 409 时重新读取、复核并为新意图生成新 UUID。原版本即使换 UUID 也不能重复消费。
- snapshot 中保留原始 ID 和数量。products 中缺少相应 ID 表示不可用。移除后以当前版本 PUT，确认成功再结账。收藏中的下架商品不阻塞购买其他商品。

## 健康检查

`GET /api/health/live` 仅报告进程存活。`GET /api/health/ready` 和兼容路径 `/api/health` 检查持久化依赖。Production 断库时 ready 和业务请求返回 503。Redis 断开时仍可就绪，cache 显示 off。EC2 模板只在内部提供探针。

## 排查请求

| 现象 | 检查项 |
| --- | --- |
| 400 | 对照 [Zod 契约](../src/types/index.ts) 检查字段、分类、数量和重复 ID |
| 401 / 403 | 检查令牌是否过期、账号是否在当前环境创建，以及是否具有所需角色 |
| 404 | 区分未知路径、商品缺失和不属于当前用户的订单 |
| 409 | 检查重复注册、订单请求 ID 或购物数据版本冲突 |
| 429 | 暂停后重试。注册与登录共享每分钟 15 次的限额，全局为每分钟 180 次，代理后可能共用 IP |
| 5xx | 从响应头取 `X-Request-Id`，在 API 日志查同一 requestId，核对数据库状态 |
