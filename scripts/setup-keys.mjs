// Fill .env.local with fresh Sepolia test keys for every role, without touching values already set.
// node scripts/setup-keys.mjs   → then fund the printed deployer address with Sepolia ETH.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, formatEther, http } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';

const file = new URL('../.env.local', import.meta.url);
const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
const env = Object.fromEntries(lines.map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)).filter(Boolean).map(([, key, value]) => [key, value.trim()]));
if (/127\.0\.0\.1|localhost/.test(env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? '')) throw new Error('.env.local points at a local chain. Move it aside (e.g. to .env.localchain) first.');

const roles = {
  DEPLOYER_PRIVATE_KEY: 'Deployer and Bloxchain broadcaster: deploys contracts, submits signed requests, pays gas',
  BLOX_OWNER_PRIVATE_KEY: 'Bloxchain account owner: configures roles and signs mandates',
  BLOX_RECOVERY_PRIVATE_KEY: 'Bloxchain recovery: can recover the account if the owner key is lost',
  AGENT_PRIVATE_KEY: 'Buyer agent: may only sign placeBid requests for the account',
  FORMAT_AGENT_PRIVATE_KEY: 'LangGraph format agent signer',
  SELLER_AGENT_PRIVATE_KEY: 'Seller agent: opens delegated lots',
};
const added = [];
const set = (key, value) => { if (!env[key]) { env[key] = value; added.push(key); } };
for (const key of Object.keys(roles)) set(key, generatePrivateKey());
set('BROADCASTER_PRIVATE_KEY', env.DEPLOYER_PRIVATE_KEY);
set('SEPOLIA_RPC_URL', 'https://ethereum-sepolia-rpc.publicnode.com');
set('NEXT_PUBLIC_SEPOLIA_RPC_URL', env.SEPOLIA_RPC_URL);
set('RPC_TIMEOUT_MS', '90000');

// Rewrite in place: keep existing lines and comments, fill empty keys, append what was missing.
const present = new Set();
const kept = lines.filter((line, index) => line || index < lines.length - 1).map((line) => {
  const key = line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1];
  if (key) present.add(key);
  return key && added.includes(key) ? `${key}=${env[key]}` : line;
});
const output = [...kept, ...added.filter((key) => !present.has(key)).map((key) => `${key}=${env[key]}`)];
writeFileSync(file, `${output.join('\n')}\n`);
chmodSync(file, 0o600);

console.log(added.length ? `Added to .env.local: ${added.join(', ')}` : '.env.local already has every key');
for (const [key, label] of Object.entries(roles)) console.log(`  ${privateKeyToAccount(env[key]).address}  ${label}`);
const deployer = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY).address;
const balance = await createPublicClient({ chain: sepolia, transport: http(env.SEPOLIA_RPC_URL, { timeout: 15_000 }) }).getBalance({ address: deployer }).catch(() => null);
console.log(`\nDeployer balance: ${balance === null ? 'unknown (RPC unreachable)' : `${formatEther(balance)} Sepolia ETH`}`);
if (!balance) console.log(`Fund ${deployer} with ~0.05 Sepolia ETH (e.g. https://cloud.google.com/application/web3/faucet/ethereum/sepolia), then deploy.`);
