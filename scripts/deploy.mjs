import { readFileSync } from 'node:fs';
import solc from 'solc';
import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';

const source = readFileSync(new URL('../contracts/Auction3.sol', import.meta.url), 'utf8');
const out = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { 'Auction3.sol': { content: source } }, settings: { evmVersion: 'cancun', optimizer: { enabled: true }, viaIR: true, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
for (const error of out.errors ?? []) if (error.severity === 'error') throw new Error(error.formattedMessage);
if (process.argv.includes('--check')) {
  console.log('Auction3 compiled successfully');
  process.exit(0);
}
if (!process.env.DEPLOYER_PRIVATE_KEY || !process.env.SEPOLIA_RPC_URL) throw new Error('Set DEPLOYER_PRIVATE_KEY and SEPOLIA_RPC_URL');
const chain = { chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) };
const reader = createPublicClient(chain);
if (await reader.getChainId() !== sepolia.id) throw new Error('RPC must point to Sepolia');
const wallet = createWalletClient({ ...chain, account: privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY) });
const compiled = out.contracts['Auction3.sol'].Auction3;
const hash = await wallet.deployContract({ abi: compiled.abi, bytecode: `0x${compiled.evm.bytecode.object}`, value: 0n });
const receipt = await reader.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error(`Deployment failed: ${hash}`);
console.log(`NEXT_PUBLIC_AUCTION_ADDRESS=${receipt.contractAddress}`);
