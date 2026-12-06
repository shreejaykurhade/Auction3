import { existsSync, readFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, isAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi, nextAgentAction } from '../lib/auction.js';
import { describeOutcome, governedCall } from '../lib/governed.js';

const saved = existsSync(new URL('../.agent-state.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('../.agent-state.json', import.meta.url), 'utf8')) : {};
const env = { ...process.env, BLOXCHAIN_ACCOUNT: process.env.BLOXCHAIN_ACCOUNT || saved.account, AUCTION_ID: process.env.AUCTION_ID || saved.lot };
const target = env.NEXT_PUBLIC_AUCTION_ADDRESS;
const account = env.BLOXCHAIN_ACCOUNT;
const strategy = env.AGENT_STRATEGY ?? 'patient';
if (!isAddress(target ?? '') || !isAddress(account ?? '') || !env.AUCTION_ID || !env.SEPOLIA_RPC_URL || !env.AGENT_PRIVATE_KEY || !env.BROADCASTER_PRIVATE_KEY) {
  throw new Error('Configure the auction, governed account, Sepolia RPC and agent keys. See .env.example.');
}
if (!['patient', 'steady', 'competitive'].includes(strategy)) throw new Error('Unknown bidding strategy');
const id = BigInt(env.AUCTION_ID);
// Signed into the meta-tx as the bid's own budget; Glamsterdam storage writes cost more than the old 350k allowed.
const BID_GAS = BigInt(env.BID_INNER_GAS ?? 1_500_000);
const chain = { chain: sepolia, transport: http(env.SEPOLIA_RPC_URL, { timeout: Number(env.RPC_TIMEOUT_MS ?? 60_000) }) };
const reader = createPublicClient(chain);
if (await reader.getChainId() !== sepolia.id) throw new Error('RPC must point to Sepolia');
const agent = privateKeyToAccount(env.AGENT_PRIVATE_KEY);
const broadcaster = privateKeyToAccount(env.BROADCASTER_PRIVATE_KEY);
if (agent.address === broadcaster.address) throw new Error('Use a separate agent signer and broadcaster');
const agentWallet = createWalletClient({ ...chain, account: agent });
const broadcasterWallet = createWalletClient({ ...chain, account: broadcaster });
const query = { address: target, abi: auctionAbi };

async function tick() {
  const block = await reader.getBlock();
  const [lot, [cap, expiry], logs] = await Promise.all([
    reader.readContract({ ...query, functionName: 'getLot', args: [id], blockNumber: block.number }),
    reader.readContract({ ...query, functionName: 'mandates', args: [id, account], blockNumber: block.number }),
    reader.getContractEvents({ ...query, eventName: 'BidAccepted', args: { id }, fromBlock: block.number > 64n ? block.number - 64n : 0n, toBlock: block.number }),
  ]);
  if (lot.closed || block.timestamp >= expiry) return false;
  if (lot.awaitingStart) {
    console.log('Waiting for the seller or seller agent to open bidding');
    return true;
  }
  if (block.timestamp >= lot.end) return false;
  const activeBidders = new Set(logs.map((event) => event.args.bidder)).size;
  const action = nextAgentAction({ lot, bidder: account, cap, seconds: Number(lot.end - block.timestamp), activeBidders, strategy });
  console.log(action.reason);
  if (action.amount === undefined) return true;
  const result = await governedCall({ reader, chain: sepolia, account, signerWallet: agentWallet, broadcasterWallet, target, abi: auctionAbi, functionName: 'placeBid', args: [id, action.amount], operationName: env.BID_OPERATION_TYPE ?? 'AUCTION3_BID', gas: BID_GAS, ttl: 30n });
  if (!result.completed) throw new Error(`Governed bid did not complete: ${describeOutcome(result)}`);
  console.log(`Bid ${action.amount} points confirmed through Bloxchain account ${account}: ${result.hash}`);
  return true;
}

do {
  if (!await tick() || !process.argv.includes('--watch')) break;
  await new Promise((resolve) => setTimeout(resolve, 5000));
} while (true);
