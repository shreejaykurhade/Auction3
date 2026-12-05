import { createPublicClient, http, isAddress } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle, isPhysicalLot } from '../lib/auction.js';

const address = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
if (!isAddress(address ?? '')) throw new Error('Set NEXT_PUBLIC_AUCTION_ADDRESS.');
const reader = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL?.trim() || 'https://ethereum-sepolia-rpc.publicnode.com') });
if (await reader.getChainId() !== sepolia.id) throw new Error('Use a Sepolia RPC.');
const block = await reader.getBlock();
const options = { address, abi: auctionAbi, blockNumber: block.number };
const count = await reader.readContract({ ...options, functionName: 'count' });
const cursor = process.argv[2] ? BigInt(process.argv[2]) : count;
if (cursor < 0n || cursor > count) throw new Error('Invalid lot cursor.');
const ids = Array.from({ length: Number(cursor > 20n ? 20n : cursor) }, (_, index) => cursor - BigInt(index));
const lots = await Promise.all(ids.map(async (id) => ({ id, ...await reader.readContract({ ...options, functionName: 'getLot', args: [id] }) })));
const open = lots.filter((lot) => !lot.awaitingStart && !lot.closed && lot.end > block.timestamp).map((lot) => ({ id: lot.id, title: displayLotTitle(lot.title), itemType: isPhysicalLot(lot.title) ? 'physical' : 'digital', asset: { standard: ['ERC721', 'ERC20', 'ERC1155', 'Ownership'][lot.asset.standard], token: lot.asset.token, id: lot.asset.id, amount: lot.asset.amount }, seller: lot.seller, end: lot.end, minimumBidPoints: lot.high ? lot.high + lot.increment : lot.reserve }));
console.log(JSON.stringify({ chainId: sepolia.id, address, nextCursor: cursor > 20n ? cursor - 20n : null, open }, (_, value) => typeof value === 'bigint' ? String(value) : value, 2));
