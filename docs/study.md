# Product Explorer 学习笔记

> 历史笔记，记录接入 API 前的路由修复。当前 [详情页](../src/pages/ProductDetail/ProductDetailPage.tsx) 使用 TanStack Query 请求商品，由 [NestJS](../server/catalog.ts) 返回 404，再显示 Product Not Found。现在正常和异常状态共用返回链接，列表已按页展示。复测见 [浏览器测试](../e2e/shop.spec.ts)。

## 01 · 2026-12-14 · 商品找不到时，为什么还能进入详情页？

**目标**　学会分别判断 URL 能否匹配页面、页面能否找到数据，以及返回链接能否到达目标。

### 先观察两个不同的错误页面

| 输入地址 | 谁负责处理 | 页面内容 |
| --- | --- | --- |
| `/products/1` | ProductDetailPage 找到 ID 1 | 商品详情 |
| `/products/999` | ProductDetailPage 找不到 ID 999 | Product Not Found |
| `/products/abc` | ProductDetailPage 将 abc 转为 NaN，查找失败 | Product Not Found |
| `/product` | 通配路由 `*` | 404 Page Not Found |

[routes.tsx](../src/routes.tsx) 中的 `/products/:id` 会匹配一个动态路径段。React Router 只根据路径结构选页面。即使商品不存在，详情组件也可以正常挂载。

[ProductDetailPage.tsx](../src/pages/ProductDetail/ProductDetailPage.tsx) 再用 `useParams()` 读取参数。URL 中的 `"1"` 是字符串，商品 ID 是数字，所以组件先执行 `Number(id)`，再用 `find` 查找。没有匹配项时，`find` 返回 `undefined`，组件进入 `if (!product)` 分支并提前返回。这种写法叫 **early return**，也让 TypeScript 在后续代码中将 product 收窄为 Product。

### 为什么只改一行？

正常详情和异常详情各自渲染一个 Link。正常分支已指向列表，异常分支少写了一个 s。

```diff
- <Link to="/product"
+ <Link to="/products"
```

`Link` 的 `to` 决定生成的链接地址。这里用明确的绝对路径，因为用户可能直接从书签进入详情页，浏览器历史中的上一页不一定是商品列表。

### 为什么 TypeScript 没有报错？

当前项目中两个路径都是合法的字符串，Link 的类型没有约束它们必须出现在路由表中。要验证用户能否回到列表，需要检查渲染出的链接和目标页面。

### Regression Testing · 回归测试

1. 修复前先复现。访问 `/products/999`，检查主内容区的 Back to Products，实际地址为 `/product`，与期望不符。
2. 修复后重复同一检查，确认链接为 `/products`，目标页显示 Showing 20 of 20 products。
3. 再覆盖非数字参数、有效商品和完全未知的路径，确认正常流程与 404 仍按预期工作。

本次用 `createMemoryRouter` 在内存中提供初始地址，用 `renderToStaticMarkup` 生成 HTML。测试读取主内容区链接并渲染其目标，避免把 Header 中原本正确的 Products 链接误当成测试对象。静态渲染未模拟鼠标点击或浏览器历史。

**自测**　如果只测试 `/products/1`，能发现这个 Bug 吗？试着在组件中分别找到两处 Back to Products，指出每处需要什么数据条件才能显示。
