// The buyer agent, run by the site's server. The budget is the onchain mandate on Auction3 (cap and expiry), so the
// contract itself refuses any bid above it. A tick reads the lot and bids the minimum over the current high bid,
// through the Bloxchain account, only when the account has been outbid and that bid fits the budget.
import { createPublicClient, createWalletClient, http, isAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi, nextAgentAction } from './auction.js';
import { governedAccount } from './governance.js';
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
    ready: true, auction, reader, account: governedAccount,
    agentWallet: wallet(keys.agent), broadcasterWallet: wallet(keys.broadcaster), ownerWallet: keys.owner ? wallet(keys.owner) : null,
  };
}

const call = (setup, signerWallet, functionName, args, operationName, gas) => governedCall({
  reader: setup.reader, chain: sepolia, account: setup.account, signerWallet, broadcasterWallet: setup.broadcasterWallet,
  target: setup.auction, abi: auctionAbi, functionName, args, operationName, gas, ttl: 60n,
});

/** Lot, mandate and recent bidders for one lot, read at one block. */
export async function readLot(setup, id) {
  const block = await setup.reader.getBlock();
  const query = { address: setup.auction, abi: auctionAbi, blockNumber: block.number };
  const [lot, [cap, expiry], logs] = await Promise.all([
    setup.reader.readContract({ ...query, functionName: 'getLot', args: [id] }),
    setup.reader.readContract({ ...query, functionName: 'mandates', args: [id, setup.account] }),
    setup.reader.getContractEvents({ address: setup.auction, abi: auctionAbi, eventName: 'BidAccepted', args: { id }, fromBlock: block.number > 300n ? block.number - 300n : 0n, toBlock: block.number }).catch(() => []),
  ]);
  return { now: block.timestamp, lot, cap, expiry, activeBidders: new Set(logs.map((event) => event.args.bidder)).size };
}

/** Set (or with cap 0, stop) the agent's budget for a lot. The account owner signs; it lasts until the lot's hard end. */
export async function setBudget(setup, id, cap) {
  if (!setup.ownerWallet) throw new Error('The account owner key is not on this server, so the owner must sign the budget in their wallet.');
  const { lot, now } = await readLot(setup, id);
  if (lot.seller === '0x0000000000000000000000000000000000000000') throw new Error('That lot does not exist.');
  if (lot.closed || lot.cancelled) throw new Error('That lot is closed.');
  const expiry = (lot.hardEnd > now ? lot.hardEnd : now) + 600n;
  const result = await call(setup, setup.ownerWallet, 'setMandate', [id, cap, expiry], 'AUCTION3_MANDATE', MANDATE_GAS);
  if (!result.completed) throw new Error(`The account did not set the budget: ${describeOutcome(result)}`);
  return { hash: result.hash, cap, expiry };
}

/** One decision for one lot: bid the minimum over the high bid if outbid and within budget, otherwise say why not. */
// With `origin` (the site's URL) the bid goes through x402: ask for it, get 402, pay by sending placeBid (0 Sepolia
// ETH, gas only), retry with the proof, get 200. Without it (scripts) the bid is sent directly.
export async function tick(setup, id, strategy = 'steady', { origin } = {}) {
  const { lot, cap, expiry, now, activeBidders } = await readLot(setup, id);
  const base = { lot: id, high: lot.high, leader: lot.leader, cap, expiry, leading: lot.leader.toLowerCase() === setup.account.toLowerCase() };
  if (cap === 0n || now >= expiry) return { ...base, acted: false, reason: cap === 0n ? 'No budget set' : 'The budget has expired' };
  const action = nextAgentAction({ lot, bidder: setup.account, cap, seconds: Number(lot.end > now ? lot.end - now : 0n), activeBidders, strategy });
  if (action.amount === undefined) return { ...base, acted: false, reason: action.reason };
  const send = async () => {
    const result = await call(setup, setup.agentWallet, 'placeBid', [id, action.amount], 'AUCTION3_BID', BID_GAS);
    if (!result.completed) throw new Error(`The bid of ${action.amount} did not complete: ${describeOutcome(result)}`);
    return result.hash;
  };
  let hash, x402 = null;
  if (origin) {
    const url = `${origin}/api/x402/bid?lot=${id}&amount=${action.amount}&bidder=${setup.account}`;
    const paid = await payForBid({ url, auction: setup.auction, lot: id, amount: action.amount, payer: setup.account, pay: send });
    hash = paid.settlement.transaction;
    x402 = { status: [402, 200], paid: paid.settlement.amount, network: paid.settlement.network, gasUsed: paid.settlement.gasUsed };
  } else {
    hash = await send();
  }
  return { ...base, acted: true, amount: action.amount, hash, x402, high: action.amount, leader: setup.account, leading: true, reason: `${lot.high === 0n ? `Opening bid: ${action.amount} pts` : `Bid ${action.amount} pts over ${lot.high} pts`}${x402 ? ' · paid via x402: 0 Sepolia ETH, gas only' : ''}` };
}

/** Every open lot that has a live budget for the account. */
export async function lotsWithBudget(setup) {
  const count = await setup.reader.readContract({ address: setup.auction, abi: auctionAbi, functionName: 'count' });
  const now = (await setup.reader.getBlock()).timestamp;
  const ids = [];
  for (let id = count; id >= 1n && ids.length < 20 && count - id < 50n; id--) {
    const [lot, [cap, expiry]] = await Promise.all([
      setup.reader.readContract({ address: setup.auction, abi: auctionAbi, functionName: 'getLot', args: [id] }),
      setup.reader.readContract({ address: setup.auction, abi: auctionAbi, functionName: 'mandates', args: [id, setup.account] }),
    ]);
    if (!lot.closed && !lot.cancelled && lot.end > now && cap > 0n && expiry > now) ids.push(id);
  }
  return ids;
}
