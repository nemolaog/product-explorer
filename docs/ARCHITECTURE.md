# 系统架构

```mermaid
flowchart LR
  Web[React Router] --> Query[TanStack Query]
  Web --> Local[Zustand]
  Local --> Guest[Guest localStorage]
  Local -->|Authenticated sync| API[NestJS REST]
  Query --> API
  Android[Android] --> API
  iOS[iOS] --> API
  Graph[GraphQL catalog] --> Catalog
  API --> Catalog
  API --> Identity[JWT and roles]
  API --> Commerce[Basket and orders]
  Catalog --> Cache[(Redis)]
  Catalog --> Store
  Commerce --> Store
  Identity --> Store
  Store[Zod typed tables] --> DB[(MongoDB or memory)]
```

## Web

src/main.tsx 挂载 QueryClientProvider 和 RouterProvider。src/routes.tsx 使用 Layout、Header、Outlet 与 ScrollRestoration。首页、商品、详情、购物车直接加载。收藏、账号、管理后台使用懒加载。未知路径与商品不存在分别处理。

| 路径 | 职责 |
| --- | --- |
| / | 四类入口、精选商品、会话内最近浏览四件商品 |
| /products | URL 保存 q、category、sort、page。200ms 防抖，默认每页 8 件 |
| /products/:id | 商品属性、评分、用户评价、相关商品、收藏、加购 |
| /favorites、/cart | 游客持久化、账号同步、购物车数量与模拟结账 |
| /account | 注册、登录、显示名称、订单明细与取消 |
| /admin | 管理员统计、商品 CRUD、分类属性与关系编辑 |

src/api.ts 统一 HTTP 请求、Zod 响应校验、QueryClient、会话及同步队列。状态变更串行写入，减少同一页面内乱序覆盖。登录后不把账号购物数据写入游客存储。旧商品快照通过 legacyProduct 补齐知识字段。种子商品用类型图标展示，支持 Unsplash 图片及失败回退。

## API 与数据

server/main.ts 挂载控制器、Helmet、限流、异常过滤器、JSON 日志和 Swagger。server/auth.ts 负责 scrypt 加盐哈希、JWT 签发与角色校验。服务端从当前账号读取角色，注册接口拒绝额外 role 字段。

| REST 前缀 /api | 权限 | 职责 |
| --- | --- | --- |
| GET health、docs、docs-json | 公开 | 状态及接口契约 |
| GET products、products/:id | 公开 | 分页、搜索、排序、详情、推荐 |
| POST graphql | 公开 | 只读 product、products |
| POST register、login | 公开 | 账号和短期访问令牌 |
| GET/PUT me、basket | 登录 | 个人资料、购物车与收藏 |
| GET basket/products | 登录 | 一次取回已保存商品的最新快照 |
| PUT products/:id/review | 登录 | 每用户每商品一条，可覆盖 |
| POST/GET orders、PUT orders/:id/cancel | 登录 | 只允许操作自己的模拟订单 |
| GET admin/summary、POST products、PUT/DELETE products/:id | 管理员 | 统计与知识管理 |

MongoDB 使用每集合 _id 唯一键和 value 文档。products 以数字 ID 的字符串为键。users 与 baskets 以规范化邮箱为键，购物车仅保存 ID 与数量，收藏仅保存 ID。reviews 按商品与用户组合键去重。orders 使用 UUID，请求重试按该 ID 查回历史订单，快照保存标题、整数分单价与数量。后端重新读取商品计算总价。订单与后续清空购物车仍是独立请求。

server/storage.ts 在读写边界进行 Zod 校验。建立订单 owner、评价 productId、商品 category + price 索引。小目录当前整表读取后在内存筛选，商品复合索引尚未用于分页。Redis 整目录 TTL 30 秒，商品写入后失效。未配置或 Redis 不可用时直接查存储。禁用离线命令队列，后台重试间隔上限为 5 秒。重连后清除旧缓存再恢复读取。配置 MongoDB 后连接失败会阻止启动。

## Product Knowledge

分类树采用固定 category 和可编辑 kind 两层结构。attributes 为名称和值，related 为有向商品 ID 邻接表。写入时校验引用并拒绝自关联。推荐先显示显式关联，再补同类，排除自身，最多四件。删除商品时清理入边。分类由管理员维护，没有自动分类模型。目录评分和社区评价分开展示。

移动端共享 REST 数据契约，独立维护 UI 与会话。Android 通过 ADB reverse 连接同一 Nginx 入口，登录和 Refresh 拉取 basket 与 basket/products，写入前对比服务器状态。该比较与写入不是原子操作，仍存在并发覆盖窗口。编译状态见 [进度](PROGRESS.md)。

HomePage 复用 secondary 按钮样式，分类图标按分类名映射。
