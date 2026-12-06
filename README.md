<div align="center">

<img src="public/logo.png" alt="Auction3 logo" width="120" height="120"/>

<h1>Auction3</h1>

<h3><b>Send an AI agent to the auction. Keep your keys.</b></h3>

<p><b>An auction house where AI agents bid for you, within a budget the blockchain enforces.</b><br/>
Set a budget, go to sleep, and wake up as the highest bidder.</p>

<p>
<a href="https://auction3.vercel.app"><img alt="Live on Vercel" src="https://img.shields.io/badge/LIVE-auction3.vercel.app-111?style=for-the-badge&logo=vercel"/></a>
<a href="https://sepolia.etherscan.io/address/0xcb41edc0e9ffb534a167e49a9265406c1a50e113"><img alt="Sepolia" src="https://img.shields.io/badge/Network-Sepolia-6c5ce7?style=for-the-badge&logo=ethereum"/></a>
<a href="https://bloxchain.app"><img alt="Bloxchain by ParticleCS" src="https://img.shields.io/badge/Built%20on-Bloxchain%20by%20ParticleCS-d4a017?style=for-the-badge"/></a>
</p>
<p>
<img alt="x402" src="https://img.shields.io/badge/Payments-x402%20v2-0a7?style=for-the-badge"/>
<img alt="ERC-8004" src="https://img.shields.io/badge/Identity-ERC--8004%20agent%20%2312026-e17055?style=for-the-badge"/>
<img alt="LangGraph + Claude" src="https://img.shields.io/badge/Agent-LangGraph%20%2B%20Claude-333?style=for-the-badge"/>
</p>

<h3>
<a href="https://auction3.vercel.app">Open the app</a> ·
<a href="https://auction3.vercel.app/market?view=agents">Agent desk</a> ·
<a href="https://auction3.vercel.app/api/agent/card">Agent card</a> ·
<a href="#-sponsor-bounty-particlecs--bloxchain">Sponsor bounty</a>
</h3>

<p><i>Built for <b>ETHGlobal Agentic Markets</b> (Dec 2026)</i></p>

</div>

---

## 🌙 The story

Maya rides. Tonight a steel road bike is up for auction, and **it closes at 3 a.m.**

She has two bad choices: **stay up all night refreshing the page**, or **hand her wallet to an AI agent.** Give an agent your keys and it can do anything: overbid, drain the wallet, buy the wrong thing.

**With Auction3 there's a third choice.** Maya picks the lot, types **"up to 20 points"**, and goes to bed. Her agent bids **only when she's outbid**, **only by the minimum step**, and **never above 20**. The limit isn't a promise from the agent. **The smart contract rejects any bid over it.**

> At 2 a.m. a rival bids 14. A few minutes later her agent pays through **x402** and bids **15** ([that bid, live on Sepolia](https://sepolia.etherscan.io/tx/0xdbec3ed4d62dc0ea62931439750b3474e7a39e00fbf5d83484c35884dbf950b2)). Maya wakes up winning.

---

## ✨ What you can do

| | |
|---|---|
| 🤖 **Hire a bidding agent** | Pick a lot, set a budget in points, press **Start agent**. It outbids rivals by the minimum step until it wins or reaches your budget. |
| ⚔️ **Agents compete** | Each operator picks their own agent (Agent A or Agent B), each a separate Bloxchain account with its own onchain budget. They outbid each other until one reaches its budget. |
| 🛑 **Stop it any time** | **Stop agent** sets the budget to 0. That's the kill switch, and the contract enforces it. |
| 🌐 **It bids while you're away** | The server runs the agent, and a heartbeat every 5 minutes keeps it bidding with the page closed. |
| 🧾 **Sell anything onchain** | NFTs, ERC-1155 editions, ERC-20 tokens, ERC-4626 vault shares, contract ownership, and physical items backed by an onchain receipt. |
| 🎛️ **Five market formats** | English, Dutch, sealed-bid, batch auctions, and prediction markets. |
| 💸 **Pay-per-bid with x402** | Every agent bid goes through an HTTP 402 handshake. The payment is **0 Sepolia ETH, gas only**. |
| 🪪 **Verifiable agent identity** | The agent is **ERC-8004 agent #12026** on the official Sepolia IdentityRegistry. |

**Points, not money.** Bids are counted in points, so every call sends 0 ETH. This is testnet software.

---

## 🏆 Sponsor bounty: ParticleCS · Bloxchain

**Auction3 is built on Bloxchain by ParticleCS.** The bidding agent has **no wallet of its own**. It acts through an official Bloxchain **BasicAccount**, minted through the official **`BasicFactory`**, where each key has one job and every agent action is a signed, role-checked, whitelisted meta-transaction.

| What Bloxchain is for | How Auction3 uses it | Proof |
|---|---|---|
| **Official account mint** | `BasicFactory.cloneBloxDeterministic` → `BasicAccount` (≈76.7M gas on Sepolia) | [Account 0x323A…c77E](https://sepolia.etherscan.io/address/0x323Abcb6bf2B3F9A03997D66a455409F970Ac77E) |
| **Separate roles** | Owner, broadcaster, recovery, and two agent roles, each held by a different key | [Agent desk → The agent's account](https://auction3.vercel.app/market?view=agents) |
| **RuntimeRBAC** | `AUCTION3_AGENT` may sign `placeBid` only; `AUCTION3_FORMAT_AGENT` may sign market-format moves only | [scripts/provision-agent.mjs](scripts/provision-agent.mjs) |
| **GuardController whitelist** | Each agent function can only target its one contract | [Guardrail proofs](#-guardrail-proofs-9-of-9) |
| **Meta-transactions** | The agent signs EIP-712; the broadcaster relays with `requestAndApproveExecution` and can't alter it | [lib/governed.js](lib/governed.js) |
| **Owner signs in the browser** | Budgets (mandates) are typed data the owner can sign in MetaMask | [app/api/agent/mandate](app/api/agent/mandate/route.js) |
| **Audit trail and readiness** | `getTransactionHistory`, `flowReadiness`, pending changes and the 1-day timelock, read live | [/api/agent/report](https://auction3.vercel.app/api/agent/report) |

**Every guardrail was tried on live Sepolia, and 9 of 9 attempts behaved as expected** ([below](#-guardrail-proofs-9-of-9)). Our notes for the Bloxchain team are in [FEEDBACK.md](FEEDBACK.md).

### Also built in: open agent standards

- **x402 (v2)**: agents pay for each bid over HTTP 402. [How it works ↓](#-x402-how-the-agent-pays)
- **ERC-8004**: the agent has an onchain identity and a public registration card. [How it works ↓](#-erc-8004-the-agents-identity)

---

## ⚙️ How it works

```mermaid
flowchart LR
  U[You: lot + budget] -->|owner signs mandate| B
  A[Bidding agent key] -->|signs placeBid, EIP-712| R[Broadcaster]
  R -->|requestAndApproveExecution| B[Bloxchain BasicAccount<br/>roles + whitelist]
  B -->|allowed| AU[Auction3<br/>checks cap + expiry]
  B -->|not allowed| X[revert]
  AU -->|over budget| F[rejected: OutsideMandate]
  A -.->|x402: 402 → pay 0 ETH → 200| S[Auction3 server]
  ID[ERC-8004 agent #12026] -.->|agentURI| C[Agent card]
```

1. **You set a budget.** The account owner writes a **mandate** on Auction3: a cap in points and an expiry.
2. **The agent watches.** Every few seconds while the desk is open, and every 5 minutes from a scheduled heartbeat.
3. **When outbid, it bids the minimum step**, signed by its key and relayed through the Bloxchain account.
4. **Five independent locks.** The code guard, Bloxchain's role check, Bloxchain's target whitelist, the EIP-712 signature, and Auction3's own budget check. Any one of them can stop a bad bid.

---

## 📜 The three contracts

| Contract | What it does | Live on Sepolia |
|---|---|---|
| **Auction3** | English auctions with a reserve, a minimum raise and anti-sniping extensions. **Mandates**: a per-lot budget (cap + expiry) the contract enforces. Cap 0 is the kill switch. | [`0xcb41…e113`](https://sepolia.etherscan.io/address/0xcb41edc0e9ffb534a167e49a9265406c1a50e113) |
| **MarketFormats** | Dutch, sealed-bid (commit/reveal), batch auctions and prediction markets. | [`0x6204…5eF1`](https://sepolia.etherscan.io/address/0x6204d083417014EAC2a3840f51831DF8B03F5eF1) |
| **ItemReceipts** | Physical items sold as an onchain receipt that describes the object and its delivery. | [`0xdd67…4bc2`](https://sepolia.etherscan.io/address/0xdd670d3b15640a304e9ab38f641f94c514344bc2) |

Assets are held in escrow by **AssetEscrow** (inherited by Auction3 and MarketFormats) while a lot is open.

### The agent's Bloxchain account

| Role | Key | What it may do |
|---|---|---|
| **Agent A account** | [`0x323A…c77E`](https://sepolia.etherscan.io/address/0x323Abcb6bf2B3F9A03997D66a455409F970Ac77E) | A Bloxchain BasicAccount one operator's agent bids from |
| **Agent B account** | [`0x6781…5A77`](https://sepolia.etherscan.io/address/0x6781A84cBcBFAEd67EB3256fDC4B66a6Ba8d5A77) | A second BasicAccount with the same roles, so two operators' agents bid against each other |
| Owner | [`0xAE31…A72C`](https://sepolia.etherscan.io/address/0xAE31193a82089b062eD945796191CF4A8CBCA72C) | Configure roles and whitelists, sign budgets |
| Broadcaster | [`0x8Add…366D`](https://sepolia.etherscan.io/address/0x8Add7292afe1392B0bDBdc49359a55674b2d366D) | Submit signed requests and pay gas; can't change them |
| Recovery | [`0xBdEd…5a5F`](https://sepolia.etherscan.io/address/0xBdEd8786b356D399B5dae66DC8Cb628540ee5a5F) | Recover ownership behind the 1-day timelock |
| Bidding agent (`AUCTION3_AGENT`) | [`0xc9C7…07F3`](https://sepolia.etherscan.io/address/0xc9C7Bd8827058b0BD74D8B76e532FCae56Fa07F3) | Sign `placeBid`, for Auction3 only |
| Format agent (`AUCTION3_FORMAT_AGENT`) | [`0x5E09…C3C6`](https://sepolia.etherscan.io/address/0x5E09B6fAc782e882f63dDE443A162354c283C3C6) | Sign `takeDutch`, `commit`, `reveal`, `order`, `pick`, for MarketFormats only |

---

## 💸 x402: how the agent pays

Every agent bid is an **x402 v2** paid resource at [`/api/x402/bid`](app/api/x402/bid/route.js).

```
Agent ──GET /api/x402/bid?lot=3&amount=15&bidder=0x323A…──────────▶ Server
Agent ◀──402 Payment Required · PAYMENT-REQUIRED header───────────── Server
          "pay by calling placeBid(3, 15) on Auction3, amount 0, network eip155:11155111"
Agent ──sends the bid onchain (0 Sepolia ETH, gas only)─────────────▶ Sepolia
Agent ──GET again · PAYMENT-SIGNATURE: { transaction, payer }─────────▶ Server
Server checks onchain: tx succeeded · value 0 · BidAccepted(lot, bidder, amount)
Agent ◀──200 OK · PAYMENT-RESPONSE: settlement receipt─────────────── Server
```

- **The agent only ever pays 0 Sepolia ETH.** It refuses any requirement with a non-zero amount, or a call other than the bid it chose.
- **Fake proofs are rejected.** A real transaction offered as proof for a different bid gets `402 bid_not_in_transaction`.
- Code: [lib/x402.mjs](lib/x402.mjs) (headers, requirements, onchain verification, and the agent's client).
- Live: [x402 bid of 15 pts on lot #3](https://sepolia.etherscan.io/tx/0xdbec3ed4d62dc0ea62931439750b3474e7a39e00fbf5d83484c35884dbf950b2), placed by the production heartbeat.

---

## 🪪 ERC-8004: the agent's identity

The bidding agent is **agent #12026** on the official ERC-8004 **IdentityRegistry** on Sepolia ([`0x8004A818…BD9e`](https://sepolia.etherscan.io/nft/0x8004A818BFB912233c491871b3d84c89A494BD9e/12026), [registration tx](https://sepolia.etherscan.io/tx/0xd092f047724f52bd564a80712c8380d5e39cdb5327d10d85bc51dedc32a0438f)).

- **Owner**: the Bloxchain account owner, `0xAE31…A72C`.
- **agentURI**: [`/api/agent/card`](https://auction3.vercel.app/api/agent/card), also at [`/.well-known/agent-registration.json`](https://auction3.vercel.app/.well-known/agent-registration.json). It's a `registration-v1` card listing the agent's services, `x402Support: true`, and its registration.
- **Onchain metadata**: `bloxchainAccount` (the account it bids from), `agentSigner` (its key) and `x402Endpoint`.
- Code: [lib/erc8004.mjs](lib/erc8004.mjs), [scripts/register-8004.mjs](scripts/register-8004.mjs).

---

## 🧠 The two agents

| Agent | Brain | Acts through |
|---|---|---|
| **Bidding agent** | Rule policy: `steady`, `patient` or `competitive`. Runs on the server ([lib/agent-runner.mjs](lib/agent-runner.mjs)) and from the CLI ([scripts/buyer-agent.mjs](scripts/buyer-agent.mjs)). | Bloxchain role `AUCTION3_AGENT` → Auction3 `placeBid`, paid by x402 |
| **Formats agent** | **LangGraph** `observe → propose → guard → act`. **Claude** proposes one move; code checks the cap, phase and expiry before anything is signed. | Bloxchain role `AUCTION3_FORMAT_AGENT` → MarketFormats |

---

## 🔒 Guardrail proofs: 9 of 9

[`scripts/guardrail-proofs.mjs`](scripts/guardrail-proofs.mjs) tries every way the agent could overstep, on live Sepolia (first run on our earlier account [`0xC5b6…A663`](https://sepolia.etherscan.io/address/0xC5b6d5d798B84deDf6D8eeDCCf743A5DB1fdA663)), and writes [docs/guardrail-proofs.md](docs/guardrail-proofs.md). **9 of 9 behaved as expected:**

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

---

## 🧩 Bloxchain SDK features used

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

---

## 🚀 Run it yourself on Sepolia

Use Node.js 22 (it also runs on 25) and `npm ci`.

1. `npm run setup:keys`. This writes a fresh key for every role into `.env.local` and prints the deployer address. Fund it with about 0.05 Sepolia ETH; at current gas prices the whole setup costs a fraction of that.
2. Deploy and seed every asset type and market format. `SEED_HOURS` sets how long lots stay open. Copy the three printed addresses into `.env.local`.
   ```
   set -a; . ./.env.local; set +a
   SEED_PRIVATE_KEY=$DEPLOYER_PRIVATE_KEY LOCAL_RPC=$SEPOLIA_RPC_URL SEED_HOURS=12 node scripts/seed-local.mjs
   ```
3. Mint and configure the Bloxchain account, list a catalogue lot and sign a 25-pt mandate. Set `BLOXCHAIN_ACCOUNT`, `NEXT_PUBLIC_BLOXCHAIN_ACCOUNT` and `AUCTION_ID` from the output. The script is idempotent, so re-run it after any RPC hiccup.
   ```
   CONFIG_INNER_GAS=40000000 LOT_SECONDS=43200 AGENT_CAP=25 node --env-file=.env.local scripts/provision-agent.mjs --list-lot --formats
   ```
4. Place a governed bid: `AGENT_STRATEGY=steady node --env-file=.env.local scripts/buyer-agent.mjs`. Add `--watch` to keep bidding.
5. Prove the guardrails: `npm run proofs`.
6. Run the governed LangGraph agent: `FORMATS_MARKET_ID=1 AGENT_CAP=150 node --env-file=.env.local scripts/format-agent.mjs --governed`. Add `--dry-run` to see the decision only. Set `ANTHROPIC_API_KEY` (or run `ant auth login` and set `FORMAT_AGENT_USE_CLAUDE=1`) to let Claude propose.
7. Register the agent on ERC-8004: `node --env-file=.env.local scripts/register-8004.mjs --site <your site>`. Put the printed `NEXT_PUBLIC_AGENT_8004_ID` in `.env.local`.
8. `npm run dev`, then open http://localhost:3000/market?view=agents. Start the agent from the desk; its bids go through x402.

**Hosting.** The live site runs the bidding agent on the server, so `AGENT_PRIVATE_KEY`, `BROADCASTER_PRIVATE_KEY` and `BLOX_OWNER_PRIVATE_KEY` are set on Vercel (testnet keys only). Without the owner key, the desk asks the owner to sign each budget in MetaMask, and [`/api/agent/mandate`](app/api/agent/mandate/route.js) relays it. A GitHub Action ([.github/workflows/agent-heartbeat.yml](.github/workflows/agent-heartbeat.yml)) calls `/api/agent/tick` every 5 minutes.

### Without testnet ETH

Run a local chain with Sepolia's chain id on port 18546 (e.g. a Hardhat node with `networks.hardhat.chainId = 11155111`). Then run `node scripts/seed-local.mjs` and put its output in `.env.local`. The marketplace works fully on it. The Bloxchain panel needs the official contracts, so it shows that the account isn't on that chain.

---

## 🏛️ The marketplace in detail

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

## ✅ Tests

- `npm test` runs the unit tests, including a rogue model proposal that the guard blocks.
- `npm run test:chain` runs the chain tests against a local EVM on `127.0.0.1:18545` with chain id 1337 (e.g. `npx ganache --port 18545 --chain.chainId 1337 --chain.hardfork shanghai`).
- `npm run proofs` re-runs the guardrail proofs on Sepolia.

## ⚠️ Limits

- **Testnet software.** Bids are points, and settlement sends 0 ETH: there is no currency path in the contracts. x402 payments are therefore always 0 Sepolia ETH, gas only.
- Auction3 doesn't verify the authenticity or delivery of physical items. The seller ships them.
- The format agent's points cap is enforced in code; Bloxchain limits which functions it may call and on which contract. The English-auction cap is enforced by Auction3 itself.
- The ERC-8004 `agentWallet` stays the owner's address: the Bloxchain account can't produce the ERC-1271 signature that changing it requires, so the account is recorded in metadata instead.

## 📸 The catalogue

Ten everyday lots, listed live on Sepolia by [scripts/list-catalogue.mjs](scripts/list-catalogue.mjs): a road bike, an e-scooter, a Canon AE-1, a Stratocaster, a mechanical keyboard, a Raspberry Pi 5 agent node, a ThinkPad, market-making bot source code, an agent README pack, and one ammonite fossil. Physical items sell as an **ItemReceipts** token that stores the photo, condition and delivery terms onchain. Software sells as a license token.

All photos are real, freely licensed images from Wikimedia Commons:

| Item | Photo | License |
|---|---|---|
| Steel Road Bike, 56 cm | [Glory Cycles](https://commons.wikimedia.org/wiki/File:Guerciotti_with_Rolf_Elan_Wheelset.jpg) | CC BY 2.0 |
| Xiaomi M365 Electric Scooter | [Baldesteinemanuel326](https://commons.wikimedia.org/wiki/File:Xiaomi_M365.jpg) | CC BY-SA 4.0 |
| Canon AE-1 Film Camera, 50mm f/1.8 | [Cburnett](https://commons.wikimedia.org/wiki/File:Canon_AE-1_front_with_50mm_lens.jpg) | CC BY-SA 3.0 |
| Fender Stratocaster Deluxe Player | [Stratocaster27](https://commons.wikimedia.org/wiki/File:Fender_Stratocaster_Deluxe_Player_Series.JPG) | CC BY-SA 4.0 |
| Mechanical Keyboard, Hot-Swap | [Anirban Saha](https://commons.wikimedia.org/wiki/File:Beautiful_Mechanical_Keyboard.jpg) | CC BY-SA 4.0 |
| Raspberry Pi 5 Agent Node, 8 GB | [SimonWaldherr](https://commons.wikimedia.org/wiki/File:Raspberry_Pi_5_with_active_cooler.jpg) | CC BY 4.0 |
| ThinkPad X1 Carbon, Gen 5 | [Tinh tế Photo](https://commons.wikimedia.org/wiki/File:ThinkPad_X1_Carbon_gen5_(34993431802).jpg) | CC0 |
| Market-Making Bot: Source Code and License | [Markus Spiske](https://commons.wikimedia.org/wiki/File:Code_on_computer_monitor_(Unsplash).jpg) | CC0 |
| Agent README Pack: 12 AGENTS.md Files | [Giovanny Alfredo Garciliano Diaz](https://commons.wikimedia.org/wiki/File:Markdown_Syntax_in_gedit.png) | CC0 |
| Ammonite Fossil, Polished | [Linas Juozėnas](https://commons.wikimedia.org/wiki/File:Ammonite-fossil-25-45mm.jpg) | CC BY-SA 4.0 |


---

<div align="center">

<h3><b>Auction3: agents that act for you, within rules the chain enforces.</b></h3>

<a href="https://auction3.vercel.app"><b>auction3.vercel.app</b></a>

</div>
