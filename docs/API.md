# API 实操

以下示例使用 PowerShell，在同一终端按顺序运行。先按 [开发指南](DEVELOPMENT.md) 启动应用。示例默认访问内存环境，使用 Compose 时把第一行改成 `$api = 'http://127.0.0.1:8080/api'`。完整路由见 [架构](ARCHITECTURE.md)，运行时契约见 `/api/docs-json`。

## 只读检查

```powershell
$api = 'http://127.0.0.1:3000/api'
Invoke-RestMethod "$api/health"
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
$basket = @{ cart = $lines; favorites = @(1, 3) } | ConvertTo-Json -Depth 5
Invoke-RestMethod "$api/basket" -Method Put -Headers $auth -ContentType $json -Body $basket
$payload = @{ cart = $lines; requestId = [guid]::NewGuid().ToString() } | ConvertTo-Json -Depth 5
$order = Invoke-RestMethod "$api/orders" -Method Post -Headers $auth -ContentType $json -Body $payload
$order | Select-Object id, status, totalCents
Invoke-RestMethod "$api/orders/$($order.id)/cancel" -Method Put -Headers $auth
```

种子商品 1 的单价为 8,999 美分，两件合计 `17998`。取消后状态为 `cancelled`。结账请求仅提交 ID、数量与 UUID。同一账号重试原请求可取回已创建的订单。新订单请生成新 UUID。API 不自动清空购物车，Web 在收到成功响应后单独同步。

## 排查请求

| 现象 | 检查项 |
| --- | --- |
| 400 | 对照 [Zod 契约](../src/types/index.ts) 检查字段、分类、数量和重复 ID |
| 401 / 403 | 检查令牌是否过期、账号是否在当前环境创建，以及是否具有所需角色 |
| 404 | 区分未知路径、商品缺失和不属于当前用户的订单 |
| 409 | 检查重复注册或订单请求 ID 冲突 |
| 429 | 暂停后重试。注册与登录共享每分钟 15 次的限额，全局为每分钟 180 次，代理后可能共用 IP |
| 5xx | 从响应头取 `X-Request-Id`，在 API 日志查同一 requestId，核对数据库状态 |
