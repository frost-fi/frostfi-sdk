# @frostfi/react

React hooks and Next.js server helpers for FrostFi, built on TanStack Query. See the
[React guides](https://frostfi.io/docs/react/setup).

- `@frostfi/react` is for the browser: hooks, the provider and `Hydrate`.
- `@frostfi/react/server` is for Server Components: `createServerApi` and `prefetch`.

Both use `src/queries.ts`, which is why server data hydrates into hooks with no second request.
