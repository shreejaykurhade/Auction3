// LangGraph market-formats agent.
// node --env-file=.env.local scripts/format-agent.mjs [--watch] [--dry-run]
// Env: FORMATS_MARKET_ID, AGENT_CAP, AGENT_STRATEGY (patient|steady|competitive), AGENT_PICK (optional),
//      AGENT_MANDATE_EXPIRY (unix seconds, optional), FORMAT_AGENT_PRIVATE_KEY, SEPOLIA_RPC_URL,
//      NEXT_PUBLIC_FORMATS_ADDRESS, and optionally ANTHROPIC_API_KEY / `ant auth login` to let Claude propose.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createPublicClient, createWalletClient, defineChain, http, isAddress, zeroHash } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { buildFormatAgent } from '../lib/format-agent.js';
import { formatsAbi, sealedCommitment } from '../lib/formats.js';

const contract = process.env.NEXT_PUBLIC_FORMATS_ADDRESS?.trim();
const key = process.env.FORMAT_AGENT_PRIVATE_KEY?.trim();
const rpc = process.env.SEPOLIA_RPC_URL?.trim();
if (!contract || !isAddress(contract)) throw new Error('Set NEXT_PUBLIC_FORMATS_ADDRESS');
if (!key || !rpc) throw new Error('Set FORMAT_AGENT_PRIVATE_KEY and SEPOLIA_RPC_URL');
const chainId = Number(process.env.FORMATS_CHAIN_ID ?? sepolia.id);
const network = chainId === sepolia.id ? sepolia : defineChain({ id: chainId, name: 'Local EVM', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const transport = http(rpc, { timeout: Number(process.env.RPC_TIMEOUT_MS ?? 60_000) });
const reader = createPublicClient({ chain: network, transport });
const account = privateKeyToAccount(key);
const wallet = createWalletClient({ chain: network, transport, account });
if (await reader.getChainId() !== chainId) throw new Error(`RPC is not chain ${chainId}`);

const marketId = BigInt(process.env.FORMATS_MARKET_ID ?? '1');
const mandate = {
  cap: BigInt(process.env.AGENT_CAP ?? '0'),
  strategy: process.env.AGENT_STRATEGY ?? 'steady',
  pick: process.env.AGENT_PICK || undefined,
  expiry: process.env.AGENT_MANDATE_EXPIRY || undefined,
};
const saltFile = new URL('../.agent-salts.json', import.meta.url);
const salts = existsSync(saltFile) ? JSON.parse(readFileSync(saltFile, 'utf8')) : {};
const saltId = `${chainId}:${contract.toLowerCase()}:${marketId}:${account.address.toLowerCase()}`;

const read = (functionName, args) => reader.readContract({ address: contract, abi: formatsAbi, functionName, args });
const chain = {
  async snapshot(id) {
    const [market, block] = await Promise.all([read('getMarket', [id]), reader.getBlock()]);
    if (market.creator === '0x0000000000000000000000000000000000000000') throw new Error(`Market ${id} does not exist`);
    const [commitment, ordered, pick] = await Promise.all([read('commitments', [id, account.address]), read('ordered', [id, account.address]), read('picks', [id, account.address])]);
    return {
      id, market, now: block.timestamp,
      price: market.kind === 0 ? await read('dutchPrice', [id]) : 0n,
      book: market.kind === 2 ? await read('getBook', [id]).then(([buyOrders, sellOrders]) => ({ buyOrders, sellOrders })) : { buyOrders: [], sellOrders: [] },
      tally: market.kind === 3 ? await read('getTally', [id]) : [0n, 0n, 0n],
      mine: { creator: market.creator.toLowerCase() === account.address.toLowerCase(), committed: commitment !== zeroHash, ordered, pick },
    };
  },
  async execute(id, decision) {
    const points = BigInt(decision.points ?? 0);
    let call;
    if (decision.action === 'takeDutch') call = ['takeDutch', [id, points]];
    else if (decision.action === 'buy') call = ['order', [id, false, points, 0n]];
    else if (decision.action === 'pick') call = ['pick', [id, decision.outcome]];
    else if (decision.action === 'close') call = ['closeAuction', [id]];
    else if (decision.action === 'commit') {
      const salt = `0x${randomBytes(32).toString('hex')}`;
      salts[saltId] = { points: points.toString(), salt };
      writeFileSync(saltFile, JSON.stringify(salts, null, 2));
      call = ['commit', [id, sealedCommitment({ chainId, contract, id, bidder: account.address, points, salt })]];
    } else if (decision.action === 'reveal') {
      const saved = salts[saltId];
      if (!saved) throw new Error('No stored salt for this sealed bid');
      call = ['reveal', [id, BigInt(saved.points), saved.salt]];
    } else throw new Error(`Unsupported action ${decision.action}`);
    const [functionName, args] = call;
    await reader.simulateContract({ account, address: contract, abi: formatsAbi, functionName, args });
    const hash = await wallet.writeContract({ address: contract, abi: formatsAbi, functionName, args, value: 0n });
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(`Transaction reverted: ${hash}`);
    return hash;
  },
};

let model;
if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.FORMAT_AGENT_USE_CLAUDE === '1') {
  const { ChatAnthropic } = await import('@langchain/anthropic');
  model = new ChatAnthropic({ model: process.env.FORMAT_AGENT_MODEL ?? 'claude-opus-5-5', maxTokens: 4000, outputConfig: { effort: 'low' } });
}
const agent = buildFormatAgent({ chain, model, dryRun: process.argv.includes('--dry-run') });
console.log(`Agent ${account.address} · market #${marketId} · cap ${mandate.cap} · ${mandate.strategy} · proposer: ${model ? model.model : 'rules'}`);

async function tick() {
  const state = await agent.invoke({ marketId, mandate });
  for (const line of state.log) console.log(line);
  return state;
}
if (!process.argv.includes('--watch')) await tick();
else {
  for (;;) {
    try {
      const state = await tick();
      if (state.snapshot.market.settled) { console.log('Market settled; stopping.'); break; }
    } catch (error) { console.error(error.shortMessage ?? error.message); }
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.AGENT_INTERVAL_MS ?? 12000)));
  }
}
