# 系统架构

```mermaid
flowchart LR
  Web[React Router] --> Query[TanStack Query]
  Web --> Local[Zustand]
  Local --> Guest[Guest localStorage]
  Local -->|Authenticated sync| API[NestJS REST]
  Query --> API
  Android[Android] --> API
  iOS[iOS prototype] -.-> API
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

src/api.ts 统一 HTTP 请求、Zod 响应校验、QueryClient、会话及同步队列。首页推荐、商品列表和详情共用 productReadOptions，网络失败或 HTTP 500、502、503、504 时退避重试，开发环境最多 9 次，生产环境最多 3 次。状态变更串行写入，减少同一页面内乱序覆盖。登录后不把账号购物数据写入游客存储。旧商品快照通过 legacyProduct 补齐知识字段。种子商品用类型图标展示，支持 Unsplash 图片及失败回退。

## API 与数据

[可运行的 REST 和 GraphQL 请求](API.md) 覆盖商品查询、注册、购物数据和订单。

server/main.ts 挂载控制器、Helmet、限流、异常过滤器、JSON 日志和 Swagger。server/auth.ts 负责 scrypt 加盐哈希、JWT 签发与角色校验。服务端从当前账号读取角色，注册接口拒绝额外 role 字段。

| REST 前缀 /api | 权限 | 职责 |
| --- | --- | --- |
| GET health、docs、docs-json | 公开 | 状态及接口契约 |
| GET products、products/:id | 公开 | 分页、搜索、排序、详情、推荐 |
| POST graphql | 公开 | 只读 product、products |
| POST register、login | 公开 | 账号和短期访问令牌 |
| GET/PUT me、basket | 登录 | 个人资料、购物车与收藏 |
| GET basket/snapshot | 登录 | 根据一次读取的 basket 解析对应商品，目录与 basket 不共享事务 |
| GET basket/products | 登录 | 一次取回已保存商品的最新快照 |
| PUT products/:id/review | 登录 | 每用户每商品一条，可覆盖 |
| POST/GET orders、PUT orders/:id/cancel | 登录 | 只允许操作自己的模拟订单 |
| GET admin/summary、POST products、PUT/DELETE products/:id | 管理员 | 统计与知识管理 |

MongoDB 使用每集合 _id 唯一键和 value 文档。products 以数字 ID 的字符串为键。users 与 baskets 以规范化邮箱为键，购物车仅保存 ID 与数量，收藏仅保存 ID。reviews 按商品与用户组合键去重。新订单的 _id 由规范化账号和 UUID 组成，保留旧 UUID 键读取路径。快照记录消费版本、标题、整数分单价与数量。

server/storage.ts 在读写边界进行 Zod 校验。建立订单 owner、评价 productId、商品 category + price 索引。小目录当前整表读取后在内存筛选，商品复合索引尚未用于分页。Redis 整目录 TTL 30 秒，商品写入后失效。未配置或 Redis 不可用时直接查存储。禁用离线命令队列，后台重试间隔上限为 5 秒。重连后清除旧缓存再恢复读取。配置 MongoDB 后连接失败会阻止启动。

## 生产模式

server/runtime.ts 集中校验服务端环境。内存限开发和测试使用。生产模式在启动时连接 MongoDB，并对每个业务请求执行带超时的可用性检查，避免断库时通过 Redis 返回过期目录。代价是每个请求多一次数据库往返。该检查与业务写入之间仍可能发生短时故障，客户端需遵守幂等重试契约。Redis 冷启动失败时通过数据库读目录，重连清缓存后恢复。

## Product Knowledge

商品通过固定的 `category` 枚举和自由填写的 `kind` 字段分类。系统没有独立的分类树集合。attributes 为名称和值，related 为有向商品 ID 邻接表。写入时校验引用并拒绝自关联。推荐先显示显式关联，再补同类，排除自身，最多四件。删除商品时清理入边。管理员可以为商品选择分类和编辑类型。新增顶级分类需要修改共享 schema 和首页图标映射。目录评分和社区评价分开展示。

移动端共享 REST 数据契约，独立维护 UI 与会话。Android 通过 ADB reverse 连接同一 Nginx 入口，登录和 Refresh 获取 basket/snapshot。Web 在登录、手动刷新、窗口重新获得焦点和网络恢复时拉取。编译状态见 [进度](PROGRESS.md)。

## 购物车与收藏的并发控制

```mermaid
flowchart LR
  A[客户端保存基线] --> B[编辑购物车或收藏]
  B --> C{服务端原子比较版本}
  C -->|一致| D[写入并返回新版本]
  C -->|409| E[读取最新快照]
  E --> F{三方比较}
  F -->|独立修改| B
  F -->|目标相同| G[采用最新值]
  F -->|数量冲突| H[保留远端数量并提示]
```

MongoDB 按账号 _id 和 value.version 执行 replaceOne。新账号和无版本的历史记录从 0 开始，只有版本 0 可 upsert，首次写入竞争造成的重复键也映射为 409。内存模式在同一同步代码段内比较和替换。Redis 不参与购物数据写入。

Web 按会话串行发送，合并时纳入请求期间的编辑。Android 一次提交一个操作。两端最多自动重试两次。收藏按 ID 重放新增和移除。购物车比较每个 ID 的目标数量，删除表示缺失。清空只删除基线中存在且远端未改量的行。两端无后台推送。购物数据快照从商品表解析商品，绕开 Redis 目录缓存。Web 将未解析的购物车与收藏条目分开维护，仍参与合并和删除，金额只来自已解析条目。

## 认证和游客贡献

表单提交时同步生成 generation。认证请求、旧同步队列、快照请求和 Web Lock 都可能等待。每段等待结束后检查代次，锁内在读取游客存储前再次检查。登出即使没有 active 会话也无条件推进代次。已失效请求不会建立会话、提交购物数据或弹出登录成功提示。已发送的注册仍可能在服务端创建账号。

首次合并把 UUID、基准版本和游客商品贡献写入当前标签页按账号区分的 sessionStorage。MongoDB 通过同一条 updateOne 完成版本比较、排除重复 UUID、写入 basket 和追加回执。订单消费和普通保存均保留 receipts。内存路径在同步段执行等价逻辑。快照在同一次文档读取中获取回执和数据。确认成功后只重放发送后的用户编辑。每次成功合并至少推进一个版本，所以在允许的 32 版本窗口内，已接受的 ID 不会被 32 个更新的 ID 挤出。超窗只提示手动复核。

## 同源多标签页

- 登录后每个标签页独立持有内存会话，按账号打开 BroadcastChannel。PUT 购物数据、创建订单或取消订单成功后，只发送 basket 或 orders 通知。接收端用自己的凭据刷新，订单通知还会使对应账号的订单查询失效。退出时关闭频道。后台暂停、消息丢失或浏览器不支持频道时仍可手动刷新。
- 游客标签页用 storage 事件重新读取经 Zod 校验的本地数据。Web Locks 把重新读取、编辑和保存排成串行操作，登录时认领游客数据也使用同一把锁。已登录标签页不再把空列表写回游客存储。退出后加载此时的游客数据。无 Web Locks 时仍可同步更新，但同时写入没有互斥保证。
- 跨设备继续依赖版本校验、手动刷新及 Web 焦点刷新。浏览器频道仅针对同源标签页。

## 结账提交与恢复

```mermaid
flowchart TD
  Read[读取账号购物车并补写待处理订单] --> Key{已存在该请求吗}
  Key -->|是| Replay[比对版本和明细后返回订单或冲突]
  Key -->|否| Price[校验完整购物车并读取单价]
  Price --> CAS{按版本条件写入购物车}
  CAS -->|冲突| Check[重新检查同一请求或返回 409]
  CAS -->|成功| Commit[空购物车 + 原收藏 + 新版本 + pending 订单]
  Commit --> Project[以账号与 UUID 唯一插入 orders]
  Project --> Ack[按 pending.id 清除待处理标记]
```

消费的提交点是 baskets 单文档条件写成功。条件包括账号、版本以及没有 pending。内存路径在同一同步段写入购物数据和待处理订单。商品计价在条件写前完成，普通改价尚未锁定。MongoDB 下架先设置 retiring，使商品退出新计价，再递增涉及该商品的购物车版本，最后删除商品。并发结账若先于该账号版本递增提交则成交，之后不能沿用旧版本。进程重启会继续清理未完成的下架，可能额外增加一次版本。该机制不提供所有账号共同的数据库事务。另一个设备先保存时旧结账失败。先成交时后续操作基于新版本，重放订单不会修改新购物车。

共享 MongoDB 的多个 API 进程通过相同的版本过滤条件与订单唯一键协调。内存模式仅支持单进程。每个账号最多挂起一份完整订单。启动、管理汇总、账号购物车读取、订单查询、取消及重试会尝试补写。重复插入时核对原订单归属和版本，保留已有取消状态。恢复只清理匹配的标记。订单表长期不可写时保留 pending 并阻止覆盖。内存重启会丢失全部内容，MongoDB 的恢复依赖持久卷。

## 数据一致性边界

| 场景 | 当前行为 | 影响 |
| --- | --- | --- |
| 登录合并 | 收藏按 ID 去重，购物车同一 ID 取较大数量 | 降低重复登录导致重复加购的风险 |
| 购物数据同步 | 按用户及版本条件写入，冲突后做三方合并 | 同一商品出现不同数量目标时保留服务端值，提示用户复核 |
| 提交订单 | 同一购物车版本只能消费一次，订单表允许稍后恢复 | 响应丢失后按原 UUID 与内容重试，客户端刷新最新快照 |
| 商品变更 | 管理员写入后清理 Redis 目录和当前 Web 的商品查询缓存 | 其他设备已有的快照不会被主动推送更新 |
| 商品删除 | 清理其他商品的关联边，订单保留历史快照 | 关系更新未使用多文档事务，购物数据可能仍引用失效商品 |
