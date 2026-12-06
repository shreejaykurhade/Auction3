import { createPublicClient, getAddress, http, isAddress, parseAbi } from 'viem';
import { sepolia } from 'viem/chains';

// The Bloxchain account the buyer agent bids from. Its live governance is served by /api/agent/report.
const configuredAccount = process.env.NEXT_PUBLIC_BLOXCHAIN_ACCOUNT?.trim() || '0x8A2551FD8Ce7D7b260632E17354d837B686dFE02';
export const governedAccount = isAddress(configuredAccount, { strict: false }) ? getAddress(configuredAccount.toLowerCase()) : configuredAccount;
// Every agent account the site runs, one per operator: NEXT_PUBLIC_AGENT_ACCOUNTS (comma-separated), else just the one above.
// Each is its own Bloxchain account with its own onchain budgets, so two operators' agents really bid against each other.
const normalize = (value) => (isAddress(value, { strict: false }) ? getAddress(value.toLowerCase()) : null);
export const agentAccounts = [...new Set((process.env.NEXT_PUBLIC_AGENT_ACCOUNTS?.trim() || governedAccount).split(',').map((value) => normalize(value.trim())).filter(Boolean))]
  .map((address, index) => ({ address, label: `Agent ${String.fromCharCode(65 + index)}` }));
export const agentLabel = (address) => agentAccounts.find((entry) => entry.address.toLowerCase() === String(address ?? '').toLowerCase())?.label ?? null;
export const governanceUrl = `https://bloxchain.app/workspace/${sepolia.id}/${governedAccount}?view=admin-operations`;

const abi = parseAbi([
  'function owner() view returns (address)',
  'function getBroadcasters() view returns (address[])',
  'function getRecovery() view returns (address)',
  'function getTimeLockPeriodSec() view returns (uint256)',
]);

/** Owner, broadcasters, recovery and timelock of the agent's account, read at one block (for the agent desk). */
export async function readGovernance() {
  if (!isAddress(governedAccount, { strict: false })) throw new Error('Invalid governed account address.');
  const reader = createPublicClient({ chain: sepolia, transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || 'https://ethereum-sepolia-rpc.publicnode.com', { timeout: 10000, retryCount: 0 }) });
  if (await reader.getChainId() !== sepolia.id) throw new Error('The configured RPC is not on Sepolia.');
  const blockNumber = await reader.getBlockNumber();
  const read = (functionName) => reader.readContract({ address: governedAccount.toLowerCase(), abi, functionName, blockNumber });
  const [owner, broadcasters, recovery, timelock] = await Promise.all([read('owner'), read('getBroadcasters'), read('getRecovery'), read('getTimeLockPeriodSec')]);
  return { owner, broadcasters, recovery, timelock, blockNumber };
}
