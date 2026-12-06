# Bloxchain developer feedback

Notes from building Auction3's governed agents on `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0, on live Sepolia, with the official `BasicFactory` → `BasicAccount` mint. Each item names where it shows up in this repo.

## What worked well

- **Inner outcomes with decoded reasons.** `readInnerOutcomes(receipt, { address, abi })` turned "the transaction succeeded" into "the account ran it and Auction3 refused with `OutsideMandate`". Passing the target's ABI and getting the custom error by name made our over-cap and kill-switch proofs readable. ([lib/governed.js](lib/governed.js), [scripts/guardrail-proofs.mjs](scripts/guardrail-proofs.mjs))
- **`explainError` before broadcast.** Simulating a refused request and getting `NoPermission`, `TargetNotWhitelisted` or `InvalidSignature` by name let us document each refusal precisely before sending it on-chain as evidence.
- **Browser-wallet signing.** `MetaTransactionSigner.buildTypedData` plus `createSignedMetaTransactionWithSignature` was exactly the right split. The server prepares, MetaMask signs typed data with plain viem, and the server attaches the signature and relays as broadcaster. We never had to bundle the SDK into the client. ([app/api/agent/mandate/route.js](app/api/agent/mandate/route.js))
- **`readAs` / `setReadSender`.** Reading role-gated views (roles, permissions, whitelists, history) as the owner, with no wallet, made a public governance report possible. ([lib/governance-report.mjs](lib/governance-report.mjs))
- **`flowReadiness` + `formatFlowReadiness`.** One call to confirm that a flow is wired (schema, whitelist, signer grant, broadcaster grant), with the missing row named. We use it in provisioning and in the live UI.
- **`simulationMode: 'skip'`.** It made it easy to put deliberately refused requests on-chain as evidence.

## Friction we hit

1. **The handler selector needs its own grant.**
   - A signer role needs `SIGN_META_REQUEST_AND_APPROVE` on `requestAndApproveExecution`, not only on the target selector (`placeBid`).
   - Our bids failed until we added it (commit `0977ad4`).
   - `flowReadiness` takes the target selector and doesn't check the handler grant, so we check it separately in [scripts/provision-agent.mjs](scripts/provision-agent.mjs).
   - *Suggestion:* include the handler grant in `flowReadiness`, or state it on the `requestAndApproveExecution` docs.
2. **The mint under Glamsterdam gas.**
   - On Sepolia the `BasicFactory` mint uses about 77M gas. `basicFactorySendGasLimit(network)` gives the right send limit.
   - Public RPCs cap `eth_call` near 50M gas, so the SDK's pre-flight simulation of the mint always fails there. We send the mint directly with the network limit (commits `1f3656c`, `9a7d331`).
   - *Suggestion:* a `simulationMode` option on `BasicFactory.cloneBloxDeterministic`, or skip the dry run automatically when the send gas exceeds what an RPC will simulate.
3. **Inner gas budgets are signed, and repricing breaks old defaults.**
   - The inner call's gas is part of the signed meta-transaction. A 350k bid budget stopped fitting after Glamsterdam repriced storage writes. The outer transaction still succeeded, and only the inner record showed the failure (commit `efd0a06`, now 1.5M).
   - *Suggestion:* a helper that estimates the inner budget by simulating the call from the account address, plus a warning when the signed budget is close to it.
4. **`getRole` returns a tuple, not the typed object.**
   - `BaseStateMachine.getRole` is typed as `{ roleName, roleHashReturn, maxWallets, walletCount, isProtected }`, but it returns the raw array `[name, hash, maxWallets, walletCount, isProtected]`.
   - We read both shapes in [lib/governance-report.mjs](lib/governance-report.mjs).
5. **Read-after-write on load-balanced RPCs.** Right after a mandate's receipt, a read could come from a node one block behind. This isn't an SDK bug, but a retry note in the docs next to `waitForTransactionAndAssertInner` would help. We retry the read in provisioning.
6. **Discovering the history range.** `getTransactionHistory(from, to)` clamps the range, which is convenient. A `getTransactionCount()` (or `txCounter`) view would make paging explicit. To link records to Sepolia transactions we join `TransactionEvent` logs by `txId`; a helper that returns records with their settling transaction hash would save integrators that step.

## What we built on Bloxchain

- **A buyer agent that can only bid.** It bids only through the account: role `AUCTION3_AGENT`, `placeBid` on Auction3, and nothing else.
- **A second agent role, `AUCTION3_FORMAT_AGENT`, for the LangGraph agent.** It covers five MarketFormats calls, and that contract is the only whitelisted target for them.
- **Mandates signed by the owner.** The owner signs them in MetaMask and the account's broadcaster relays them. A cap-0 mandate is the kill switch.
- **Seven on-chain guardrail proofs:** one allowed bid, plus refusals by RBAC, the target whitelist, the signature check and the contract's mandate. See [docs/guardrail-proofs.md](docs/guardrail-proofs.md).
- **A public governance report** at `/api/agent/report`, rendered on the Agent desk: roles, permissions, whitelists, flow readiness and the account's audit trail.
