import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { compileContracts } from '../lib/compile.mjs';

// node scripts/deploy.mjs [--formats | --receipts] [--check]
const name = process.argv.includes('--formats') ? 'MarketFormats' : process.argv.includes('--receipts') ? 'ItemReceipts' : 'Auction3';
const envName = { MarketFormats: 'NEXT_PUBLIC_FORMATS_ADDRESS', ItemReceipts: 'NEXT_PUBLIC_RECEIPTS_ADDRESS', Auction3: 'NEXT_PUBLIC_AUCTION_ADDRESS' }[name];
const compiled = compileContracts([name])[`${name}.sol`][name];
if (process.argv.includes('--check')) {
  console.log(`${name} compiled successfully`);
  process.exit(0);
}
if (!process.env.DEPLOYER_PRIVATE_KEY || !process.env.SEPOLIA_RPC_URL) throw new Error('Set DEPLOYER_PRIVATE_KEY and SEPOLIA_RPC_URL');
const chain = { chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) };
const reader = createPublicClient(chain);
if (await reader.getChainId() !== sepolia.id) throw new Error('RPC must point to Sepolia');
const wallet = createWalletClient({ ...chain, account: privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY) });
const hash = await wallet.deployContract({ abi: compiled.abi, bytecode: `0x${compiled.evm.bytecode.object}`, value: 0n });
const receipt = await reader.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error(`Deployment failed: ${hash}`);
console.log(`${envName}=${receipt.contractAddress}`);
