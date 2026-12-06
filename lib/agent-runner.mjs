// The buyer agent, run by the site's server. The budget is the onchain mandate on Auction3 (cap and expiry), so the
// contract itself refuses any bid above it. A tick reads the lot and bids the minimum over the current high bid,
// through the Bloxchain account, only when the account has been outbid and that bid fits the budget.
import { createPublicClient, createWalletClient, http, isAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi, nextAgentAction } from './auction.js';
import { agentAccounts } from './governance.js';
import { describeOutcome, governedCall } from './governed.js';
import { payForBid } from './x402.mjs';

const BID_GAS = BigInt(process.env.BID_INNER_GAS ?? 1_500_000);
const MANDATE_GAS = BigInt(process.env.MANDATE_INNER_GAS ?? 1_500_000);
export const STRATEGIES = ['patient', 'steady', 'competitive'];
export const MAX_BUDGET = 1_000_000n;

/** Clients and keys for the agent, or the reason it cannot run on this server. */
export function agentSetup() {
  const auction = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
  const rpc = process.env.SEPOLIA_RPC_URL?.trim() || process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
  const keys = { agent: process.env.AGENT_PRIVATE_KEY?.trim(), broadcaster: process.env.BROADCASTER_PRIVATE_KEY?.trim(), owner: process.env.BLOX_OWNER_PRIVATE_KEY?.trim() };
  if (!auction || !isAddress(auction) || !rpc) return { ready: false, reason: 'The auction address or Sepolia RPC is not configured.' };
  if (!keys.agent || !keys.broadcaster) return { ready: false, reason: 'The agent keys are not configured on this server.' };
  const transport = http(rpc, { timeout: 45_000 });
  const reader = createPublicClient({ chain: sepolia, transport });
  const wallet = (key) => createWalletClient({ chain: sepolia, transport, account: privateKeyToAccount(key) });
  return {
    ready: true, auction, reader, account: agentAccounts[0].address, accounts: agentAccounts,
    agentWallet: wallet(keys.agent), broadcasterWallet: wallet(keys.broadcaster), ownerWallet: keys.owner ? wallet(keys.owner) : null,
  };
}

/** The agent account to act for: one of the configured accounts, or the first one. */
export function pickAccount(setup, value) {
  if (!value) return setup.account;
  const match = setup.accounts.find((entry) => entry.address.toLowerCase() === String(value).toLowerCase());
  if (!match) throw new Error('That is not one of this site\'s agent accounts.');
  return match.address;
}

// Every agent shares one broadcaster, so two agents acting at once (two operators, two server instances) can race for
// its nonce. Retry those, briefly and with jitter; any other failure is real.
async function call(setup, account, signerWallet, functionName, args, operationName, gas) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await governedCall({
        reader: setup.reader, chain: sepolia, account, signerWallet, broadcasterWallet: setup.broadcasterWallet,
        target: setup.auction, abi: auctionAbi, functionName, args, operationName, gas, ttl: 60n,
      });
    } catch (error) {
      if (attempt >= 3 || !/nonce|replacement|already known|underpriced/i.test(`${error.shortMessage ?? ''} ${error.message ?? ''}`)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 2500));
    }
  }
}

/** Lot, mandate and recent bidders for one lot, read at one block. */
export async function readLot(setup, id, account = setup.account) {
  const block = await setup.reader.getBlock();
  const query = { address: setup.auction, abi: auctionAbi, blockNumber: block.number };
  const [lot, [cap, expiry], logs] = await Promise.all([
    setup.reader.readContract({ ...query, functionName: 'getLot', args: [id] }),
    setup.reader.readContract({ ...query, functionName: 'mandates', args: [id, account] }),
    setup.reader.getContractEvents({ address: setup.auction, abi: auctionAbi, eventName: 'BidAccepted', args: { id }, fromBlock: block.number > 300n ? block.number - 300n : 0n, toBlock: block.number }).catch(() => []),
  ]);
  return { now: block.timestamp, lot, cap, expiry, activeBidders: new Set(logs.map((event) => event.args.bidder)).size };
}

/** Set (or with cap 0, stop) the agent's budget for a lot. The account owner signs; it lasts until the lot's hard end. */
export async function setBudget(setup, id, cap, account = setup.account) {
  if (!setup.ownerWallet) throw new Error('The account owner key is not on this server, so the owner must sign the budget in their wallet.');
  const { lot, now } = await readLot(setup, id, account);
  if (lot.seller === '0x0000000000000000000000000000000000000000') throw new Error('That lot does not exist.');
  if (lot.closed || lot.cancelled) throw new Error('That lot is closed.');
  const expiry = (lot.hardEnd > now ? lot.hardEnd : now) + 600n;
  const result = await call(setup, account, setup.ownerWallet, 'setMandate', [id, cap, expiry], 'AUCTION3_MANDATE', MANDATE_GAS);
  if (!result.completed) throw new Error(`The account did not set the budget: ${describeOutcome(result)}`);
  return { hash: result.hash, cap, expiry, account };
}

/** One decision for one lot: bid the minimum over the high bid if outbid and within budget, otherwise say why not. */
// With `origin` (the site's URL) the bid goes through x402: ask for it, get 402, pay by sending placeBid (0 Sepolia
// ETH, gas only), retry with the proof, get 200. Without it (scripts) the bid is sent directly.
export async function tick(setup, id, strategy = 'steady', { origin, account = setup.account } = {}) {
  const { lot, cap, expiry, now, activeBidders } = await readLot(setup, id, account);
  const base = { lot: id, account, high: lot.high, leader: lot.leader, cap, expiry, leading: lot.leader.toLowerCase() === account.toLowerCase() };
  if (cap === 0n || now >= expiry) return { ...base, acted: false, reason: cap === 0n ? 'No budget set' : 'The budget has expired' };
  const action = nextAgentAction({ lot, bidder: account, cap, seconds: Number(lot.end > now ? lot.end - now : 0n), activeBidders, strategy });
  if (action.amount === undefined) return { ...base, acted: false, reason: action.reason };
  const send = async () => {
    const result = await call(setup, account, setup.agentWallet, 'placeBid', [id, action.amount], 'AUCTION3_BID', BID_GAS);
    if (!result.completed) throw new Error(`The bid of ${action.amount} did not complete: ${describeOutcome(result)}`);
    return result.hash;
  };
  let hash, x402 = null;
  if (origin) {
    const url = `${origin}/api/x402/bid?lot=${id}&amount=${action.amount}&bidder=${account}`;
    const paid = await payForBid({ url, auction: setup.auction, lot: id, amount: action.amount, payer: account, pay: send });
    hash = paid.settlement.transaction;
    x402 = { status: [402, 200], paid: paid.settlement.amount, network: paid.settlement.network, gasUsed: paid.settlement.gasUsed };
  } else {
    hash = await send();
  }
  return { ...base, acted: true, amount: action.amount, hash, x402, high: action.amount, leader: account, leading: true, reason: `${lot.high === 0n ? `Opening bid: ${action.amount} pts` : `Bid ${action.amount} pts over ${lot.high} pts`}${x402 ? ' · paid via x402: 0 Sepolia ETH, gas only' : ''}` };
}

/** Every open lot with a live budget, for each agent account: [{ id, account }]. */
export async function lotsWithBudget(setup) {
  const count = await setup.reader.readContract({ address: setup.auction, abi: auctionAbi, functionName: 'count' });
  const now = (await setup.reader.getBlock()).timestamp;
  const ids = [];
  for (let id = count; id >= 1n && ids.length < 20 && count - id < 50n; id--) {
    const lot = await setup.reader.readContract({ address: setup.auction, abi: auctionAbi, functionName: 'getLot', args: [id] });
    if (lot.closed || lot.cancelled || lot.end <= now) continue;
    for (const { address: account } of setup.accounts) {
      const [cap, expiry] = await setup.reader.readContract({ address: setup.auction, abi: auctionAbi, functionName: 'mandates', args: [id, account] });
      if (cap > 0n && expiry > now) ids.push({ id, account });
    }
  }
  return ids;
}
