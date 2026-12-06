// Deploy AgentSeats with the site's agent accounts (Agent A, Agent B, ...). The admin is the broadcaster key, which the
// server holds to record claims. Prints NEXT_PUBLIC_AGENT_SEATS.
//   node --env-file=.env.local scripts/deploy-seats.mjs
import { createPublicClient, createWalletClient, encodeAbiParameters, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { compileContracts } from '../lib/compile.mjs';

const env = process.env;
const agents = env.NEXT_PUBLIC_AGENT_ACCOUNTS.split(',').map((value) => value.trim());
const admin = privateKeyToAccount(env.BROADCASTER_PRIVATE_KEY.trim());
const transport = http(env.SEPOLIA_RPC_URL ?? env.NEXT_PUBLIC_SEPOLIA_RPC_URL, { timeout: 90_000 });
const reader = createPublicClient({ chain: sepolia, transport });
const wallet = createWalletClient({ chain: sepolia, transport, account: admin });
const { AgentSeats } = compileContracts(['AgentSeats'])['AgentSeats.sol'];
const data = `0x${AgentSeats.evm.bytecode.object}${encodeAbiParameters([{ type: 'address[]' }], [agents]).slice(2)}`;
const hash = await wallet.sendTransaction({ data, gas: (await reader.estimateGas({ account: admin, data })) * 5n / 4n });
const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error(`AgentSeats deployment reverted: ${hash}`);
console.log(`AgentSeats ${receipt.contractAddress} (admin ${admin.address}, ${agents.length} agents) tx ${hash}`);
console.log(`NEXT_PUBLIC_AGENT_SEATS=${receipt.contractAddress}`);
