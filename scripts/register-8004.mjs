// Register the buyer agent on the ERC-8004 IdentityRegistry (Sepolia). The account owner key mints the identity token;
// its agentURI is the site's registration card, and its metadata names the Bloxchain account that bids and the key
// that signs for it. Prints the agentId to put in NEXT_PUBLIC_AGENT_8004_ID.
//   node --env-file=.env.local scripts/register-8004.mjs [--site https://auction3.vercel.app]
import { createPublicClient, createWalletClient, formatEther, http, parseEventLogs, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { IDENTITY_REGISTRY, identityAbi } from '../lib/erc8004.mjs';

const env = process.env;
const flag = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const site = flag('--site', env.AGENT_SITE ?? 'https://auction3.vercel.app').replace(/\/$/, '');
const account = env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT?.trim();
const ownerKey = env.BLOX_OWNER_PRIVATE_KEY?.trim();
const agentKey = env.AGENT_PRIVATE_KEY?.trim();
if (!account || !ownerKey || !agentKey) throw new Error('Set NEXT_PUBLIC_BLOXCHAIN_ACCOUNT, BLOX_OWNER_PRIVATE_KEY and AGENT_PRIVATE_KEY.');

const transport = http(env.SEPOLIA_RPC_URL ?? env.NEXT_PUBLIC_SEPOLIA_RPC_URL, { timeout: 60_000 });
const reader = createPublicClient({ chain: sepolia, transport });
const owner = privateKeyToAccount(ownerKey);
const wallet = createWalletClient({ chain: sepolia, transport, account: owner });
const agentURI = `${site}/api/agent/card`;
const metadata = [
  { metadataKey: 'bloxchainAccount', metadataValue: account },
  { metadataKey: 'agentSigner', metadataValue: privateKeyToAccount(agentKey).address },
  { metadataKey: 'x402Endpoint', metadataValue: toHex(`${site}/api/x402/bid`) },
];

console.log(`Owner ${owner.address} (${formatEther(await reader.getBalance({ address: owner.address }))} Sepolia ETH)`);
console.log(`agentURI ${agentURI}`);
const { request } = await reader.simulateContract({ account: owner, address: IDENTITY_REGISTRY, abi: identityAbi, functionName: 'register', args: [agentURI, metadata] });
const hash = await wallet.writeContract(request);
console.log(`register tx ${hash}`);
const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
if (receipt.status !== 'success') throw new Error('The registration transaction reverted.');
const [registered] = parseEventLogs({ abi: identityAbi, logs: receipt.logs, eventName: 'Registered' });
console.log(`Registered agentId ${registered.args.agentId} (gas ${receipt.gasUsed})`);
console.log(`NEXT_PUBLIC_AGENT_8004_ID=${registered.args.agentId}`);
