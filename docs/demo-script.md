# Demo video script (target 3:00, hard limit 4:00)

Record at 1440×900, browser zoom 90%, dark mode. Have three things open before recording: the site on `/market`, a terminal in the repo with `.env.local` loaded, and MetaMask with the **Bloxchain owner** key imported (it signs mandates) on Sepolia. Don't speed up the footage.

## 0:00 – 0:20 · The problem
**Screen:** landing page, then scroll to the agent section.
**Say:** "Agents that bid for you need your authority but shouldn't hold your keys. In Auction3, an agent bids through a Bloxchain account that lets it do exactly one thing: place a bid, up to a cap the owner signed."

## 0:20 – 0:45 · The market
**Screen:** `/market`, the auction floor. Click through a physical-receipt lot, a tokenized-stock lot and the Cabinet lot the agent is bidding on.
**Say:** "Everything here is live on Sepolia: NFTs, tokens, vault shares, editions, even contract ownership. Bids are points, and settlement sends 0 ETH. Bids from the agent are marked 'agent'."

## 0:45 – 1:25 · What the agent can do, read from the chain
**Screen:** Agent desk tab, scrolled to **The agent's account**. Pause on the summary box, then **Who holds what**, **Guarded functions** and the flow badges.
**Say:** "This panel is read live from the account: its roles, what each role may sign, which contract each function may reach, and whether each flow is wired. The agent key can sign placeBid on Auction3 and nothing else. The broadcaster submits signed requests but can't change them. Owner changes outside a signed request wait out a one-day timelock."

## 1:25 – 2:05 · Owner signs a mandate; the agent bids
**Screen:**
1. In the Agent desk, set the cap, then click **Sign**. MetaMask shows the typed request; approve it. Wait for the "Mandate set" toast.
2. In the terminal, run `node --env-file=.env.local scripts/buyer-agent.mjs`.
3. Back on the floor, click the new bid's **agent** tag. It jumps to the matching **Completed** row in the audit trail.

**Say:** "The owner signs an EIP-712 request in their wallet, and the account's broadcaster relays it, so the owner pays no gas. Now the agent bids. Its key only signs; the account checks the role, the function and the target, then calls Auction3, which checks the mandate. Every request lands in the account's own history."

## 2:05 – 2:40 · Try to break it
**Screen:**
1. Click **Stop the agent** and approve in MetaMask.
2. Run the agent again. The audit trail shows a **Refused** row with `OutsideMandate`.
3. Open `docs/guardrail-proofs.md` on GitHub and scroll the table.

**Say:** "Cap zero is the kill switch, and the next bid is refused on-chain. We tried every way out: over the cap, the agent raising its own cap, aiming at another contract, calling directly, and the broadcaster editing a signed bid. Each one is a real Sepolia transaction, refused by RBAC, the whitelist, the signature check or the mandate."

## 2:40 – 3:00 · Claude, behind three locks
**Screen:** terminal running `node --env-file=.env.local scripts/format-agent.mjs --governed --dry-run` (or live) on the Dutch market, showing observe → propose → guard → act.
**Say:** "Our LangGraph agent asks Claude for a move. A code guard checks it against the mandate, and then a second Bloxchain role, limited to MarketFormats, is the only way it reaches the chain. Auction3: agents with authority, never with your keys."
