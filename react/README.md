# @yetiswap/react

React hooks and Next.js server helpers for YetiSwap, built on TanStack Query. See the
[React](../../docs-site/content/docs/sdk/react.mdx) and [Next.js](../../docs-site/content/docs/sdk/nextjs.mdx) guides.

- `@yetiswap/react` is for the browser: hooks, the provider and `Hydrate`.
- `@yetiswap/react/server` is for Server Components: `createServerApi` and `prefetch`.

Both use `src/queries.ts`, which is why server data hydrates into hooks with no second request.

`pnpm test` runs the tests. `example/` is a real Next.js app on this package, to run against `backend/e2e/run.py --serve`.
