// Lists the catalogue on Auction3 (Sepolia) as fresh lots. Physical items are issued as ItemReceipts that carry the
// item's photo, condition and delivery terms onchain; software lots use the catalogue license tokens (FounderPass).
// Re-runnable: progress is saved in .catalogue-state.json, so a failed run continues where it stopped.
//   node --env-file=.env.local scripts/list-catalogue.mjs [--hours 96]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, parseEventLogs } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { pieces } from '../app/ui/catalogue.js';
import { STANDARD } from '../lib/assets.js';
import { auctionAbi, physicalLotPrefix } from '../lib/auction.js';
import { compileContracts } from '../lib/compile.mjs';

const env = process.env;
const hoursFlag = process.argv.indexOf('--hours');
const duration = BigInt(Math.round(Number(hoursFlag > 0 ? process.argv[hoursFlag + 1] : 96) * 3600));
const auction = env.NEXT_PUBLIC_AUCTION_ADDRESS.trim();
const receipts = env.NEXT_PUBLIC_RECEIPTS_ADDRESS.trim();
const transport = http(env.SEPOLIA_RPC_URL ?? env.NEXT_PUBLIC_SEPOLIA_RPC_URL, { timeout: 90_000 });
const reader = createPublicClient({ chain: sepolia, transport });
const seller = privateKeyToAccount((env.SELLER_PRIVATE_KEY ?? env.DEPLOYER_PRIVATE_KEY).trim());
const wallet = createWalletClient({ chain: sepolia, transport, account: seller });
const STATE = '.catalogue-state.json';
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { lots: {} };
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

// Points: opening bid and minimum raise for each catalogue item, by title.
const pricing = {
  'Steel Road Bike, 56 cm': [40n, 2n], 'Xiaomi M365 Electric Scooter': [25n, 1n], 'Canon AE-1 Film Camera, 50mm f/1.8': [15n, 1n],
  'Fender Stratocaster Deluxe Player': [60n, 3n], 'Mechanical Keyboard, Hot-Swap': [10n, 1n], 'Raspberry Pi 5 Agent Node, 8 GB': [12n, 1n],
  'ThinkPad X1 Carbon, Gen 5': [35n, 2n], 'Market-Making Bot: Source Code and License': [50n, 5n],
  'Agent README Pack: 12 AGENTS.md Files': [8n, 1n], 'Ammonite Fossil, Polished': [5n, 1n],
};
const receiptsAbi = parseAbi(['function issue(string,string,string,string,string) returns (uint256)', 'function approve(address,uint256)', 'event Issued(uint256 indexed id, address indexed issuer)']);

async function send(to, abi, functionName, args) {
  const data = encodeFunctionData({ abi, functionName, args });
  // Estimates retry: a load-balanced public RPC can answer from a node a block behind the last receipt, so a call that
  // depends on it (approving a receipt just issued) reverts in estimation until that node catches up.
  let gas;
  for (let attempt = 0; ; attempt++) {
    try { gas = (await reader.estimateGas({ account: seller, to, data })) * 5n / 4n; break; }
    catch (error) { if (attempt >= 8) throw error; await new Promise((resolve) => setTimeout(resolve, 4000)); }
  }
  const hash = await wallet.sendTransaction({ to, data, gas });
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted: ${hash}`);
  return receipt;
}

console.log(`Seller ${seller.address} · lots open for ${Number(duration) / 3600} h`);
if (!state.licenses) {
  const artifact = compileContracts(['FounderPass'])['FounderPass.sol'].FounderPass;
  const data = `0x${artifact.evm.bytecode.object}`;
  const hash = await wallet.sendTransaction({ data, gas: (await reader.estimateGas({ account: seller, data })) * 5n / 4n });
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error(`Catalogue token deployment reverted: ${hash}`);
  state.licenses = receipt.contractAddress; save();
  console.log(`Catalogue license tokens ${state.licenses}`);
}

for (const piece of pieces) {
  if (state.lots[piece.title]) { console.log(`✓ ${piece.title}: lot #${state.lots[piece.title]} (already listed)`); continue; }
  const [reserve, increment] = pricing[piece.title];
  let asset, title;
  if (piece.physical) {
    state.receipts ??= {};
    if (!state.receipts[piece.title]) {
      const issued = await send(receipts, receiptsAbi, 'issue', [piece.title, piece.description, piece.image, piece.condition, piece.delivery]);
      const [{ args }] = parseEventLogs({ abi: receiptsAbi, logs: issued.logs, eventName: 'Issued' });
      state.receipts[piece.title] = String(args.id); save();
    }
    const id = BigInt(state.receipts[piece.title]);
    await send(receipts, receiptsAbi, 'approve', [auction, id]);
    asset = { standard: STANDARD.ERC721, token: receipts, id, amount: 1n };
    title = physicalLotPrefix + piece.title;
  } else {
    await send(state.licenses, receiptsAbi, 'approve', [auction, BigInt(piece.id)]);
    asset = { standard: STANDARD.ERC721, token: state.licenses, id: BigInt(piece.id), amount: 1n };
    title = piece.title;
  }
  const created = await send(auction, auctionAbi, 'createLot', [asset, title, duration, reserve, increment]);
  const lot = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'count', blockNumber: created.blockNumber });
  state.lots[piece.title] = String(lot); save();
  console.log(`✓ ${piece.title}: lot #${lot}, opens at ${reserve} pts (+${increment})`);
}
