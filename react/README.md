# @yetiswap/react

React hooks and Next.js server helpers for YetiSwap, built on TanStack Query. See the
React guides in the YetiSwap docs.

- `@yetiswap/react` is for the browser: hooks, the provider and `Hydrate`.
- `@yetiswap/react/server` is for Server Components: `createServerApi` and `prefetch`.

Both use `src/queries.ts`, which is why server data hydrates into hooks with no second request.
