# FrostFi

The FrostFi web app: home, YetiSwap (the swap page), pools, pool detail with liquidity provision, and a portfolio. Next.js, built on `@yetiswap/react` and `@yetiswap/sdk`, with wallets through dapp-kit.

## Run it locally

Start the local stack (a fresh Sui network, the contracts, the indexer, the backend and a bot making trades):

```sh
backend/e2e/run.py --serve
# If another local network already holds port 9000:
E2E_RPC_PORT=9100 E2E_FAUCET_PORT=9223 backend/e2e/run.py --serve
```

Then, from `sdk/`:

```sh
pnpm install
cp frostfi/.env.example frostfi/.env.local   # set NEXT_PUBLIC_GRPC_URL to the port you used
pnpm --filter frostfi dev                    # http://localhost:3300
```

On localnet in `next dev`, the wallet list includes a **Local dev wallet** that signs with the funded key the stack writes, so swaps and positions work without an extension. It is never offered in a build or on a public network.

## Configuration

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_API_URL` | The YetiSwap backend API |
| `NEXT_PUBLIC_GRPC_URL` | A Sui node's gRPC endpoint. Quotes, live pool state and transactions go through it |
| `NEXT_PUBLIC_RPC_URL` | JSON-RPC for the wallet adapter. Defaults to the gRPC URL |
| `NEXT_PUBLIC_SUI_NETWORK` | `mainnet`, `testnet`, `devnet` or `localnet` |

## Notes

- Wallets only sign. Every transaction is sent through the configured node, so all wallets behave the same.
- Quotes and limits come from the chain at the moment of the trade. The backend supplies lists, prices, charts and history.
- YetiFM, the music on the swap page, is generated in the browser with Web Audio. There are no audio files. It is off until someone presses play.
