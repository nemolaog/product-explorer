# Product Explorer

Product Explorer is a commerce demo built around a question shoppers ask: **Why is this product recommended?** Each item has a category, a product type, structured attributes and links to other products. Edit those links in the admin dashboard and see how they affect the storefront.

The React storefront and Android app share a NestJS API. Orders are simulated. The project runs locally and has no public checkout or payment integration.

![Desktop storefront with category shortcuts and featured products](docs/images/storefront.png)

[Mobile web detail](docs/images/detail.png) · [Android cart](docs/images/android-basket.png) · [CI runs](https://github.com/nemolaog/product-explorer/actions/workflows/ci.yml)

## Run the project

Choose one mode. Run commands from the repository root. Each mode has its own accounts and orders.

### Quick start with Node.js

Use Node.js 24 and npm. Development can run in memory. Production requires a MongoDB connection and signing secret. See the [AWS readiness guide](docs/AWS.md) for the separate EC2 template, recovery checklist and cost assumptions.

```sh
git clone https://github.com/nemolaog/product-explorer.git
cd product-explorer
npm ci
npm run dev
```

Open the URL printed by Vite (usually [localhost:5173](http://localhost:5173)). Product pages retry automatically while the API starts. Check [API health](http://127.0.0.1:3000/api/health) or explore [Swagger UI](http://127.0.0.1:3000/api/docs). The default API stores data in memory. Restarting it resets all server data.

### Persistent demo with Docker Compose

With Docker Compose v2 and OpenSSL, run these commands in Bash. They generate a signing secret for the current shell.

```bash
export JWT_SECRET="$(openssl rand -hex 48)"
docker compose up --build --wait
curl -fsS http://127.0.0.1:8080/api/health
```

Open [the storefront](http://127.0.0.1:8080). Expect `storage: mongo` and `cache: redis` once Redis connects. Run `docker compose down` in the same shell to stop the stack and keep the MongoDB volume. See [PowerShell setup](docs/DEPLOYMENT.md) for Windows.

## Walk through the demo

1. Open **Products**, search for `wireless`, select **Electronics** and sort by ascending price. The seeded catalog returns three products. The mouse matches through its description.
2. Open **Wireless Noise Cancelling Headphones**. Its first recommendation is the speaker, an explicit link. Other electronics fill the remaining slots.
3. Save the headphones and add them to the cart. Refresh as a guest, then register under **Sign in → Create an account** with a test email and a unique demo password of at least 10 characters. Guest items merge into the account.
4. Set the quantity to two and place a demo order. Check the **$179.98** total in **Account**, then cancel the order. Refreshing the web page requires signing in again.
5. Optional admin demo: set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before starting the API using a separate, unused email. Sign in as that account and change product 1’s related IDs from `3` to `2`. The watch should now appear first. Restore `3` before running the seeded tests.

## Code guide

| Area | Implementation | What to inspect |
| --- | --- | --- |
| Web | [React routes](src/routes.tsx), [API client](src/api.ts), [stores](src/store) | URL filters, TanStack Query caching, Zustand guest state and login merge |
| Product knowledge | [Catalog](server/catalog.ts), [seed data](src/data/products.ts) | REST, read-only GraphQL, attribute editing and recommendation ranking |
| Commerce | [Identity](server/auth.ts), [orders](server/commerce.ts), [schemas](src/types/index.ts) | JWT, role checks, Zod validation and server-calculated order totals |
| Storage | [Storage adapter](server/storage.ts), [Compose](compose.yaml) | MongoDB indexes, Redis invalidation and outage recovery |
| Mobile | [Android](mobile/android), [iOS](mobile/ios) | Android Debug tested on an API 35 emulator. SwiftUI prototype awaits Xcode verification |

## Verify changes

After `npm ci`, stop any Vite dev server for this checkout before running E2E. Playwright starts its own servers. Windows uses Microsoft Edge. On Linux, install Chromium with `npx playwright install --with-deps chromium`.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e
npm audit
```

The [CI workflow](.github/workflows/ci.yml) includes synthetic cold recovery and service restarts in an isolated Compose project. The [cross-platform test](scripts/cross-platform.mjs) requires a running Android emulator. Web and Android use versioned basket writes. They merge independent changes and flag conflicting quantities for review. Signed-in browser tabs notify each other about basket and order changes. Refresh either client to see other devices’ edits. Web also refreshes on window focus and network recovery. See the [API examples](docs/API.md) and [isolated backup, restore and concurrency drills](docs/DEVELOPMENT.md).

## Documentation · 中文

[开发指南](docs/DEVELOPMENT.md) · [API 示例](docs/API.md) · [架构与数据流](docs/ARCHITECTURE.md) · [技术决策](docs/DECISIONS.md) · [部署与平台验证](docs/DEPLOYMENT.md) · [G 盘联调环境](docs/WINDOWS.md) · [验证记录](docs/PROGRESS.md) · [路线图](docs/ROADMAP.md) · [学习笔记](docs/LEARNING.md)
