# Product Explorer

A full-stack commerce portfolio focused on structured product knowledge. A NestJS API serves a React storefront and an Android app and an iOS prototype. Explore 20 seeded products, link complementary items, and follow a simulated order from cart to cancellation.

![Storefront](docs/images/storefront.png)

[Mobile product detail](docs/images/detail.png) · [Android emulator](docs/images/android-basket.png) · [Windows integration setup](docs/WINDOWS.md)

## Run locally

Use Node.js 24 with npm (also exercised on Windows with Node 25.2.1).

```sh
npm ci
npm run dev
```

Open [the storefront](http://localhost:5173), [Swagger UI](http://127.0.0.1:3000/api/docs) or [health](http://127.0.0.1:3000/api/health). Wait for both servers to start. Without configuration, data lives in the API process. Restarting the API resets accounts and orders. Use synthetic credentials only. There is no payment provider.

## Five-minute demo

1. Search for **wireless**, select Electronics and sort by price. Share the filtered URL. Inspect a product's structured attributes and related products.
2. Save a favorite, add to the cart and reload as a guest. Register a test account. Verify the merged basket and leave a review.
3. Place a demo order, inspect its line items and cancel it. Sign out, then sign in again to check account isolation.
4. With an admin account configured before startup, edit a product attribute and related IDs. Return to its detail page to see the recommendation order change.
5. POST the following JSON to `/api/graphql` to inspect the catalog via the second API surface.

```json
{"query":"{ product(id: 1) { title kind attributes { name value } related } }"}
```

## Engineering

- React, TypeScript, Tailwind CSS and React Router. TanStack Query handles server state, Zustand holds shopping interactions, Zod checks API data.
- NestJS REST and read-only catalog GraphQL. JWT identity, server-side role checks, validated inputs, JSON logs and rate limiting.
- Optional MongoDB and Redis through [Docker Compose](docs/DEPLOYMENT.md). Local Compose tests verify MongoDB restart persistence, Redis outages, automatic reconnection and cache invalidation. GitHub Actions definitions include verification and build artifacts. No public deployment.
- [Kotlin / Compose](mobile/android) and [SwiftUI](mobile/ios) share the REST contracts. Android debug builds and Web ↔ Android basket synchronization were exercised on an API 35 emulator. The iOS prototype remains uncompiled.

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run e2e` and `npm audit`. Windows E2E uses Edge. On Linux install Chromium with `npx playwright install --with-deps chromium`.

[Setup](docs/DEVELOPMENT.md) · [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Roadmap](docs/ROADMAP.md) · [Verification status](docs/PROGRESS.md) · [Learning notes](docs/LEARNING.md)
