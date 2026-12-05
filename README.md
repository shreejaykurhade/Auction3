# Auction3

## Cabinet artwork

The 10 web illustrations are stored in `public/cabinet/`, in the same order as the collection's token IDs. They are generated catalogue artwork and do not depict physical items offered for sale. Prompt template used with built-in ImageGen: “Product-mockup, square museum catalogue image of [subject]. Playful premium auction editorial, one centered object with padding, studio photography, directional soft shadow, solid pale [lavender, mint, or peach] backdrop, no captions, no watermark.”

Auction3 is a Sepolia collectible auction for browser bidders and governed buyer agents. Bids are integer points. The winning bid is displayed after settlement and the payment amount is always 0 ETH. Network gas applies. The Solidity contract exposes only nonpayable functions and has no currency transfer path.

## Run and deploy

Use Node.js 22 and `npm ci`. Copy `.env.example` to `.env.local` and configure the Sepolia RPC and local deployer key. Deploy with `node --env-file=.env.local scripts/deploy.mjs`, then save the printed contract address in `NEXT_PUBLIC_AUCTION_ADDRESS`. Run `npm run dev` to open the app locally. List a collectible using its Sepolia ERC-721 address and token ID. The browser wallet approves and deposits it. At close, any caller can settle and deliver the collectible to the winner, or return it to the seller if there were no bids.

## Seller studio

Connect the wallet that owns the Sepolia ERC-721. Pick an indexed item or enter its collection and token ID manually. Confirm the title, opening points, increment, duration in days/hours/minutes, and late-bid extension limits before escrowing the item. The app checks ownership onchain even when an item was selected from the indexer.

Choose immediate opening or assign a separate seller-agent wallet to the item. A delegated listing waits in escrow until the seller or that agent opens it. Only the seller may cancel before the first accepted bid. Neither the seller nor the assigned agent can bid directly on their own lot. Once open, no party can change the agreed rules.

To automate opening, set `SELLER_AGENT_PRIVATE_KEY`, `AUCTION_ID`, `SEPOLIA_RPC_URL`, and `NEXT_PUBLIC_AUCTION_ADDRESS` in the worker's local environment. Run `node --env-file=.env.local scripts/seller-agent.mjs` to open immediately, or add `--watch` with `SELLER_START_AT` set to an ISO timestamp. Keep the worker running for timed launches. Put only gas funds in the agent wallet. The seller can also open the lot from the browser.

Import the repository as a Next.js project in Vercel. Set `NEXT_PUBLIC_AUCTION_ADDRESS` and optionally `NEXT_PUBLIC_SEPOLIA_RPC_URL` before building. Only use a browser-safe RPC URL in a public variable. Keep all signing keys out of Vercel's frontend project. Run `npm run build` and `node scripts/deploy.mjs --check` locally to verify the app and compile Solidity.

## Governed buyer agent

Run the included Node.js worker separately from Vercel. It uses auditable rules and the official `@bloxchain/sdk` with viem, so bidding has no model dependency. Choose `patient`, `steady`, or `competitive` for `AGENT_STRATEGY`. The strategy evaluates the current minimum, recent distinct bidders, time remaining, and the onchain cap.

1. Create an official Sepolia BasicAccount using BasicFactory and set up a separate broadcaster. Fund the broadcaster for gas only.
2. As the owner, configure a standard function schema for `placeBid(uint256,uint128)` with operation type `keccak256("AUCTION3_BID")`. Allowlist the Auction3 address for that selector, grant the agent `SIGN_META_REQUEST_AND_APPROVE`, and grant the broadcaster `EXECUTE_META_REQUEST_AND_APPROVE`. The agent should only have the bid selector.
3. Configure an owner-only guarded call to `setMandate(uint256,uint128,uint64)` and execute it from the BasicAccount for the desired auction ID, cap, and expiry timestamp. A direct call from the owner's EOA writes a mandate for the EOA instead. Use a zero cap or expired timestamp to disable the mandate.
4. Fill the worker variables from `.env.example`, then run `node --env-file=.env.local scripts/buyer-agent.mjs --watch`. Omit `--watch` to evaluate a single bid. Use one worker per signer to avoid competing meta-transaction nonces.

See the [official Bloxchain setup and governed call examples](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md). Provisioning the governed account and its role and selector configuration is an explicit deploy-time step.

Per-item seller authorization is recorded by Auction3. ERC-8004 identity registration and a report endpoint are pending. A paid x402 flow is outside the zero-payment mode and is not active. The upgraded seller studio requires a new deployment of the current Auction3 contract; its lot ABI differs from the original scaffold.

