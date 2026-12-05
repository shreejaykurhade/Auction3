import { createPublicClient, createWalletClient, http, isAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi } from '../lib/auction.js';

const { SELLER_AGENT_PRIVATE_KEY, NEXT_PUBLIC_AUCTION_ADDRESS, SEPOLIA_RPC_URL, AUCTION_ID, SELLER_START_AT } = process.env;
if (!SELLER_AGENT_PRIVATE_KEY || !isAddress(NEXT_PUBLIC_AUCTION_ADDRESS ?? '') || !SEPOLIA_RPC_URL || !/^\d+$/.test(AUCTION_ID ?? '')) throw new Error('Set the seller agent key, auction address, Sepolia RPC and lot ID.');
const notBefore = SELLER_START_AT ? Date.parse(SELLER_START_AT) : 0;
if (!Number.isFinite(notBefore)) throw new Error('SELLER_START_AT must be an ISO timestamp.');
const account = privateKeyToAccount(SELLER_AGENT_PRIVATE_KEY);
const network = { chain: sepolia, transport: http(SEPOLIA_RPC_URL) };
const reader = createPublicClient(network);
const wallet = createWalletClient({ ...network, account });
if (await reader.getChainId() !== sepolia.id) throw new Error('RPC must point to Sepolia.');
const contract = { address: NEXT_PUBLIC_AUCTION_ADDRESS, abi: auctionAbi };
const id = BigInt(AUCTION_ID);
do {
  const lot = await reader.readContract({ ...contract, functionName: 'getLot', args: [id] });
  if (lot.sellerAgent.toLowerCase() !== account.address.toLowerCase()) throw new Error('This wallet is not the lot’s assigned seller agent.');
  if (lot.closed || !lot.awaitingStart) { console.log('This lot no longer needs to be started.'); break; }
  const block = await reader.getBlock();
  if (Number(block.timestamp) * 1000 >= notBefore) {
    const { request } = await reader.simulateContract({ ...contract, account, functionName: 'activateLot', args: [id] });
    const hash = await wallet.writeContract({ ...request, value: 0n });
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(`Opening transaction reverted: ${hash}`);
    console.log(`Lot ${id} opened: https://sepolia.etherscan.io/tx/${hash}`);
    break;
  }
  if (!process.argv.includes('--watch')) { console.log(`Launch is scheduled for ${new Date(notBefore).toISOString()}.`); break; }
  await new Promise((resolve) => setTimeout(resolve, 6000));
} while (true);
