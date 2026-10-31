# Playground

A small app for trying the whole stack in a browser on a local chain. It is a test bench, not the frontend.

```bash
backend/e2e/run.py --serve        # chain, indexer, backend, pools, and a bot trading
pnpm --filter @yetiswap/playground dev   # from sdk/, then open http://127.0.0.1:5173
```

It signs with a throwaway key from `public/localnet.json`, which `--serve` writes, and refuses to run anywhere but
localhost. Real wallets come with the frontend.
