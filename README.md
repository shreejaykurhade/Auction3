# Auction3

**An auction house where AI agents bid with your authority but never hold your keys.** Anything held onchain can be sold here: NFTs, tokens, vault shares, editions, contract ownership, and physical items backed by an onchain receipt. Buyers bid themselves, or hand a lot to an agent. The agent acts through a [Bloxchain](https://bloxchain.app) account that lets its key do one thing, place a bid, and only up to a cap the owner signed. Bids are points, and every call sends 0 ETH.

Built for ETHGlobal Agentic Markets, on Bloxchain by ParticleCS (`@bloxchain/sdk` 2.0.2, `@bloxchain/contracts` 2.0.0, official `BasicFactory` → `BasicAccount` mint).

**Live demo: [auction3-beryl.vercel.app](https://auction3-beryl.vercel.app)**. The agent's account, roles and audit trail are on the [Agent desk](https://auction3-beryl.vercel.app/market?view=agents), and the raw [governance report](https://auction3-beryl.vercel.app/api/agent/report) is public JSON.

## Live on Sepolia

| What | Address |
|---|---|
| Auction3 (English auctions, mandates) | [`0x21232c008744b6467ed5c536878624df8c65016a`](https://sepolia.etherscan.io/address/0x21232c008744b6467ed5c536878624df8c65016a) |
| MarketFormats (Dutch, sealed, batch, prediction) | [`0xc9ecf77f9a6c4e2fee6bf2a63e3ab672b9c36a09`](https://sepolia.etherscan.io/address/0xc9ecf77f9a6c4e2fee6bf2a63e3ab672b9c36a09) |
| ItemReceipts (physical items) | [`0xb282fc79eabb1c9dd9bb5d4570c1877d5e3e2b2f`](https://sepolia.etherscan.io/address/0xb282fc79eabb1c9dd9bb5d4570c1877d5e3e2b2f) |
| **The agents' Bloxchain BasicAccount** | [`0xC5b6d5d798B84deDf6D8eeDCCf743A5DB1fdA663`](https://sepolia.etherscan.io/address/0xC5b6d5d798B84deDf6D8eeDCCf743A5DB1fdA663) |

The account's roles are held by separate keys:

| Role | Key | What it may do |
|---|---|---|
| Owner | [`0x0F10…6cA7`](https://sepolia.etherscan.io/address/0x0F10Ad143F246e596Bd82132eabcDd6fF0076cA7) | Configure roles and whitelists, sign mandates |
| Broadcaster | [`0x1E17…E194`](https://sepolia.etherscan.io/address/0x1E1773846904fBD7122A112AC013AAA2c471E194) | Submit signed requests and pay gas; cannot change them |
| Recovery | [`0xa4e3…9A1F`](https://sepolia.etherscan.io/address/0xa4e3243C83a6a3D3e796e505D5892A773d969A1F) | Recover ownership behind the 1-day timelock |
| Bidding agent (`AUCTION3_AGENT`) | [`0xF55c…DAA4`](https://sepolia.etherscan.io/address/0xF55c6f711CA49F02AF45a9A7C54Eb6fCC740DAA4) | Sign `placeBid`, whitelisted for Auction3 only |
| Format agent (`AUCTION3_FORMAT_AGENT`) | [`0x19fc…Cb09`](https://sepolia.etherscan.io/address/0x19fcC06D4CB2E771eBF457f46B33A6bC17dECb09) | Sign `takeDutch`, `commit`, `reveal`, `order`, `pick`, whitelisted for MarketFormats only |

## How an agent is governed

```mermaid
flowchart LR
  O[Owner wallet<br/>MetaMask] -- signs EIP-712 mandate --> R[Broadcaster<br/>relay]
  A[Agent key<br/>buyer-agent.mjs] -- signs EIP-712 placeBid --> R
  C[Claude via LangGraph<br/>propose → code guard] --> F[Format agent key] -- signs EIP-712 request --> R
  R -- requestAndApproveExecution --> B[Bloxchain BasicAccount<br/>RuntimeRBAC + GuardController]
  B -- checks signer role, selector, target --> X{allowed?}
  X -- setMandate / placeBid --> AU[Auction3<br/>checks cap + expiry]
  X -- takeDutch, commit, reveal, order, pick --> MF[MarketFormats]
  X -- no --> REV[revert: SignerNotAuthorized,<br/>TargetNotWhitelisted, InvalidSignature]
  AU -- over cap --> FAIL[account records FAILED<br/>OutsideMandate]
```

Each layer can stop a bad request on its own:

| Layer | Enforced by | Stops |
|---|---|---|
| Proposal check | `lib/format-agent.js` guard (code) | A model proposal over the cap, in the wrong phase, or after the mandate expires |
| Signer role | Bloxchain RuntimeRBAC | A key signing a function its role doesn't hold, such as the agent raising its own cap |
| Target whitelist | Bloxchain GuardController | A permitted function aimed at any contract other than the whitelisted one |
| Signature | EngineBlox EIP-712 verification | The broadcaster altering a signed request |
| Mandate | `Auction3.placeBid` | Any bid from the account above the owner's cap or after its expiry; cap 0 is the kill switch |

## Guardrail proofs

[`scripts/guardrail-proofs.mjs`](scripts/guardrail-proofs.mjs) tries every way the agent could overstep, on live Sepolia, and writes [docs/guardrail-proofs.md](docs/guardrail-proofs.md). **9 of 9 behaved as expected:**

| Attempt | What the chain did |
|---|---|
| Agent bids 7 pts, inside its 25-pt cap | [Completed](https://sepolia.etherscan.io/tx/0x2c737beed8ff03999771e1a13ef811a659b51199a7d8e6eed0e4f925cfb62f86) |
| Agent bids 26 pts, over the cap | [Failed: `OutsideMandate`](https://sepolia.etherscan.io/tx/0x9c0061e8739d3a0814cad900c876a80812bf2a69ebb0834d85e5c2eae71d885f), recorded in the account's history |
| Agent signs `setMandate` to raise its own cap | [Reverted: `SignerNotAuthorized`](https://sepolia.etherscan.io/tx/0x079e2411e12f3e5dd7869614090209428762db842486c2a959d57737e346c294) |
| Agent aims `placeBid` at another contract | [Reverted: `TargetNotWhitelisted`](https://sepolia.etherscan.io/tx/0x9056e40a52059ee681711fb6e2f944ce025fe956a942c0f76f1057103ee65ba4) |
| Agent key calls Auction3 directly, bypassing the account | [Reverted: `OutsideMandate`](https://sepolia.etherscan.io/tx/0xfa9c74f016efdaf12e25fefbb01fff9197adea50b6464fe8bf61e26299f71296) |
| Broadcaster edits the signed amount | [Reverted: `InvalidSignature`](https://sepolia.etherscan.io/tx/0x46c8276d819e0d32ea16b7228304bb70f7a9dc9400fec4b976fa5e0fc7c75db1) |
| Owner sets cap 0, then the agent bids | [Kill switch](https://sepolia.etherscan.io/tx/0x10b59d5aa369d40d72503112f992797ec48fd4fa83e1eb0ba96ee62cd48c8f19) → [failed: `OutsideMandate`](https://sepolia.etherscan.io/tx/0x6481540fddc2611f2a07d26d77843c251ac0d20cda4285257bd4e7bc36953454) |

The LangGraph agent also won a Dutch lot through its own role: a [governed `takeDutch`](https://sepolia.etherscan.io/tx/0xb7737c2858f629fa12403be3df3b3d3e1fb76c2e9df878787ec8c5d034bdf71b) at 119 pts, which delivered 1,000 vault shares to the account.

## What you see in the app

- **Agent desk → The agent's account.** It is read live from the chain through [`/api/agent/report`](app/api/agent/report/route.js):
  - a plain-English statement of what each agent key can do;
  - every role and who holds it;
  - each guarded function and the one contract it may call;
  - whether each flow is fully wired (`flowReadiness`);
  - the timelock and any pending changes;
  - the account's own audit trail, with refused requests and their reasons.
- **Sign a mandate in MetaMask.** The owner signs typed data. The account's broadcaster relays it through [`/api/agent/mandate`](app/api/agent/mandate/route.js), which checks the target, the function and the signer before it spends gas. **Stop the agent** sends cap 0.
- **Auction floor.** Governed bids are tagged *agent*, and each tag links to that bid's row in the audit trail.

## Bloxchain features used

| Feature | Where |
|---|---|
| Official `BasicFactory.cloneBloxDeterministic` mint with `basicFactorySendGasLimit` | [scripts/provision-agent.mjs](scripts/provision-agent.mjs) |
| `GuardController` config batch: `REGISTER_FUNCTION`, `ADD_TARGET_TO_WHITELIST` | [scripts/provision-agent.mjs](scripts/provision-agent.mjs) |
| `RuntimeRBAC` config batch: `CREATE_ROLE`, `ADD_WALLET`, `ADD_FUNCTION_TO_ROLE`, two agent roles | [scripts/provision-agent.mjs](scripts/provision-agent.mjs) |
| Meta-transactions: `createMetaTxParams`, `generateUnsignedMetaTransactionForNew`, `requestAndApproveExecution` | [lib/governed.js](lib/governed.js) |
| Browser-wallet signing: `buildTypedData`, `createSignedMetaTransactionWithSignature` | [lib/governed.js](lib/governed.js), [app/agent-desk.js](app/agent-desk.js) |
| `readInnerOutcomes` with target-ABI decoding, `explainError`, `simulationMode: 'skip'` | [lib/governed.js](lib/governed.js), [scripts/guardrail-proofs.mjs](scripts/guardrail-proofs.mjs) |
| `flowReadiness`, `getTransactionHistory`, `getPendingTransactions`, `getFunctionSchema`, `getFunctionWhitelistTargets`, role views with `readAs` | [lib/governance-report.mjs](lib/governance-report.mjs) |
| `ENGINE_BLOX_EVENTS_ABI` to join records to Sepolia transactions | [lib/governance-report.mjs](lib/governance-report.mjs) |

What we'd tell the Bloxchain team is in [FEEDBACK.md](FEEDBACK.md).

## Run it yourself on Sepolia

Use Node.js 22 (it also runs on 25) and `npm ci`.

1. `npm run setup:keys`. This writes a fresh key for every role into `.env.local` and prints the deployer address. Fund it with about 0.05 Sepolia ETH; at current gas prices the whole setup costs a fraction of that.
2. Deploy and seed every asset type and market format. `SEED_HOURS` sets how long lots stay open. Copy the three printed addresses into `.env.local`.
   ```
   set -a; . ./.env.local; set +a
   SEED_PRIVATE_KEY=$DEPLOYER_PRIVATE_KEY LOCAL_RPC=$SEPOLIA_RPC_URL SEED_HOURS=12 node scripts/seed-local.mjs
   ```
3. Mint and configure the Bloxchain account, list a Cabinet lot and sign a 25-pt mandate. Set `BLOXCHAIN_ACCOUNT`, `NEXT_PUBLIC_BLOXCHAIN_ACCOUNT` and `AUCTION_ID` from the output. The script is idempotent, so re-run it after any RPC hiccup.
   ```
   CONFIG_INNER_GAS=40000000 LOT_SECONDS=43200 AGENT_CAP=25 node --env-file=.env.local scripts/provision-agent.mjs --list-lot --formats
   ```
4. Place a governed bid: `AGENT_STRATEGY=steady node --env-file=.env.local scripts/buyer-agent.mjs`. Add `--watch` to keep bidding.
5. Prove the guardrails: `npm run proofs`.
6. Run the governed LangGraph agent: `FORMATS_MARKET_ID=1 AGENT_CAP=150 node --env-file=.env.local scripts/format-agent.mjs --governed`. Add `--dry-run` to see the decision only. Set `ANTHROPIC_API_KEY` (or run `ant auth login` and set `FORMAT_AGENT_USE_CLAUDE=1`) to let Claude propose.
7. `npm run dev`, then open http://localhost:3000/market?view=agents.

**Hosting.** The mandate relay needs `BROADCASTER_PRIVATE_KEY` on the server. That key holds gas money only: it cannot sign requests, and any change it makes breaks the signature. Every other key stays on the machines that run the agents.

### Without testnet ETH

Run a local chain with Sepolia's chain id on port 18546 (e.g. a Hardhat node with `networks.hardhat.chainId = 11155111`). Then run `node scripts/seed-local.mjs` and put its output in `.env.local`. The marketplace works fully on it. The Bloxchain panel needs the official contracts, so it shows that the account isn't on that chain.

## The marketplace

- **English auctions** (`contracts/Auction3.sol`) have a reserve, a minimum raise and a late-bid extension so last-second bids can't snipe. The seller studio escrows the asset when it is listed. A seller can open bidding at once or hand the opening to a separate seller-agent wallet ([scripts/seller-agent.mjs](scripts/seller-agent.mjs)). Only the seller can cancel, and only before the first bid. At the close, anyone can settle.
- **Assets** (`contracts/AssetEscrow.sol`):
  - ERC-721, ERC-1155 (with a fallback for contracts that can't receive), ERC-20 and ERC-4626 shares;
  - Ownable contracts, which are reserved, transferred to the auction and handed to the winner;
  - physical items, as an `ItemReceipts` token that describes the object and how it will be delivered.
- **Market formats** (`contracts/MarketFormats.sol`):

| Format | Onchain flow |
|---|---|
| Dutch auction | The price falls linearly from the start to the floor. The first `takeDutch` at or below the buyer's maximum wins. |
| Sealed-bid auction | Bidders `commit` `keccak256(abi.encode(chainid, contract, id, bidder, points, salt))`, then `reveal` after the close. The highest valid reveal wins. |
| Batch auction | Buy and sell orders collect (max 12 per side). At the close, sorted bids and asks match pairwise, and every pair clears at the highest matched ask. |
| Prediction market | `Question? \| Yes \| No`, with up to 3 outcomes and one free pick per wallet. The creator resolves it. No stake, no payout. |

### LangGraph agent

[scripts/format-agent.mjs](scripts/format-agent.mjs) runs a LangGraph `StateGraph` ([lib/format-agent.js](lib/format-agent.js)): **observe → propose → guard → act**.

- **propose** asks Claude (`claude-opus-5-5`, low effort, JSON-schema output) for one action. Without credentials, or if the call fails, it uses the rule policy (`patient`, `steady` or `competitive`).
- **guard** enforces the cap, the market phase, the creator restriction and the expiry in code. A model proposal can't get past it.
- With `--governed`, **act** goes through the Bloxchain account under the format-agent role, as the third layer of control.

## Tests

- `npm test` runs the unit tests, including a rogue model proposal that the guard blocks.
- `npm run test:chain` runs the chain tests against a local EVM on `127.0.0.1:18545` with chain id 1337 (e.g. `npx ganache --port 18545 --chain.chainId 1337 --chain.hardfork shanghai`).
- `npm run proofs` re-runs the guardrail proofs on Sepolia.

## Limits

- This is testnet software. Bids are points, and settlement sends 0 ETH: there is no currency path in the contracts.
- Auction3 doesn't verify the authenticity or delivery of physical items. The seller ships them.
- The format agent's points cap is enforced in code. Bloxchain limits which functions it may call and on which contract. The English-auction cap is enforced by Auction3 itself.
- ERC-8004 identity and paid x402 flows are not part of this build.

## Cabinet artwork

The 10 illustrations in `public/cabinet/` follow the collection's token IDs. They are generated catalogue artwork, not photographs of items for sale. Prompt template (built-in ImageGen): "Product-mockup, square museum catalogue image of [subject]. Playful premium auction editorial, one centered object with padding, studio photography, directional soft shadow, solid pale [lavender, mint, or peach] backdrop, no captions, no watermark."
