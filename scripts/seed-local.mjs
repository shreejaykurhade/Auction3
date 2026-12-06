// Seeds a Sepolia-id chain with one listing of every asset type and every market format. By default it targets a
// local Hardhat node on 127.0.0.1:18546 and signs with its unlocked account, so the UI can be checked without
// spending testnet ETH. With SEED_PRIVATE_KEY and LOCAL_RPC set it seeds live Sepolia instead; SEED_HOURS
// stretches the lot durations. Prints the env vars to point the site at it.
import { createPublicClient, createWalletClient, encodeFunctionData, http, nonceManager, parseAbi, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { STANDARD, emptyAsset } from '../lib/assets.js';
import { auctionAbi } from '../lib/auction.js';
import { compileContracts } from '../lib/compile.mjs';
import { formatsAbi } from '../lib/formats.js';

const rpc = process.env.LOCAL_RPC ?? 'http://127.0.0.1:18546';
const transport = http(rpc, { timeout: Number(process.env.RPC_TIMEOUT_MS ?? 90_000) });
const reader = createPublicClient({ chain: sepolia, transport });
const key = process.env.SEED_PRIVATE_KEY?.trim();
const wallet = createWalletClient({ chain: sepolia, transport, account: key ? privateKeyToAccount(key, { nonceManager }) : undefined });
const signer = key ? wallet.account : (await wallet.getAddresses())[0];
const seller = key ? signer.address : signer;
const hours = BigInt(process.env.SEED_HOURS ?? '1');

const mocks = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
import {ERC4626} from '@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol';
import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {ERC1155} from '@openzeppelin/contracts/token/ERC1155/ERC1155.sol';
import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
contract StockToken is ERC20 { constructor() ERC20('Tokenized Apple Inc.', 'xAAPL') { _mint(msg.sender, 1000 ether); } }
contract YieldVault is ERC4626 { constructor(IERC20 a) ERC20('Treasury Yield Vault', 'tyUSD') ERC4626(a) {} }
contract Usd is ERC20 { constructor() ERC20('Test Dollar', 'tUSD') { _mint(msg.sender, 100000 ether); } }
contract Tickets is ERC1155 { constructor() ERC1155('') { _mint(msg.sender, 1, 200, ''); } function uri(uint256) public pure override returns (string memory) { return 'data:application/json;base64,eyJuYW1lIjoiRGV2Y29uIDIwMjcgcGFzcyIsImRlc2NyaXB0aW9uIjoiR2VuZXJhbCBhZG1pc3Npb24ifQ=='; } }
contract Domains is ERC721 { constructor() ERC721('Sepolia Names', 'SNAME') { _mint(msg.sender, 7); } function tokenURI(uint256) public pure override returns (string memory) { return 'data:application/json;base64,eyJuYW1lIjoiYXVjdGlvbi5ldGgiLCJkZXNjcmlwdGlvbiI6IkEgc2hvcnQgZG9tYWluIG5hbWUifQ=='; } }
contract LendingPool is Ownable { constructor() Ownable(msg.sender) {} }
contract FeeRouter is Ownable { constructor() Ownable(msg.sender) {} }`;
const out = compileContracts(['Auction3', 'MarketFormats', 'ItemReceipts'], { extra: { 'Mocks.sol': mocks } });

// Estimate each transaction and add 25%: Glamsterdam Sepolia reprices storage and code deposits, so fixed limits go stale.
// Retry: right after a receipt, a load-balanced public RPC can answer from a node that hasn't seen that block yet.
async function gasFor(request) {
  for (let attempt = 0; ; attempt++) {
    try { return (await reader.estimateGas({ account: seller, ...request })) * 5n / 4n; }
    catch (error) {
      if (attempt >= 6) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}
async function send(to, abi, functionName, args) {
  const data = encodeFunctionData({ abi, functionName, args });
  const hash = await wallet.sendTransaction({ account: signer, to, data, gas: await gasFor({ to, data }) });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted: ${hash}`);
  if (key) console.error(`  ${functionName} ✓ ${hash}`);
  return receipt;
}
async function deploy(file, name, args = '') {
  const c = out[file][name];
  const data = `0x${c.evm.bytecode.object}${args}`;
  const hash = await wallet.sendTransaction({ account: signer, data, gas: await gasFor({ data }) });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error(`${name} deployment reverted: ${hash}`);
  if (key) console.error(`  ${name} ✓ ${receipt.contractAddress}`);
  return receipt.contractAddress;
}

const auction = await deploy('Auction3.sol', 'Auction3');
const formats = await deploy('MarketFormats.sol', 'MarketFormats');
const receipts = await deploy('ItemReceipts.sol', 'ItemReceipts');
const stock = await deploy('Mocks.sol', 'StockToken');
const usd = await deploy('Mocks.sol', 'Usd');
const vault = await deploy('Mocks.sol', 'YieldVault', usd.slice(2).toLowerCase().padStart(64, '0'));
const tickets = await deploy('Mocks.sol', 'Tickets');
const domains = await deploy('Mocks.sol', 'Domains');
const pool = await deploy('Mocks.sol', 'LendingPool');
const router = await deploy('Mocks.sol', 'FeeRouter');

const erc20 = parseAbi(['function approve(address,uint256) returns (bool)', 'function deposit(uint256,address) returns (uint256)']);
const erc721 = parseAbi(['function approve(address,uint256)']);
const erc1155 = parseAbi(['function setApprovalForAll(address,bool)']);
const ownable = parseAbi(['function transferOwnership(address)']);
const receiptsAbi = parseAbi(['function issue(string,string,string,string,string) returns (uint256)']);

// Vault shares: deposit 5,000 tUSD.
await send(usd, erc20, 'approve', [vault, parseUnits('5000', 18)]);
await send(vault, erc20, 'deposit', [parseUnits('5000', 18), seller]);

// Auction floor (English): a physical item, tokenized stock, a domain NFT, a contract.
await send(receipts, receiptsAbi, 'issue', ['1968 Omega Seamaster 300', 'Steel case, original bracelet, box and papers.', '', 'Serviced 2025, light wear on the bezel', 'Insured courier from Lisbon, or pickup']);
await send(receipts, erc721, 'approve', [auction, 1n]);
await send(auction, auctionAbi, 'createLot', [{ standard: STANDARD.ERC721, token: receipts, id: 1n, amount: 1n }, '[Physical] 1968 Omega Seamaster 300', 3600n * hours, 10n, 1n]);
await send(stock, erc20, 'approve', [auction, parseUnits('25', 18)]);
await send(auction, auctionAbi, 'createLot', [{ standard: STANDARD.ERC20, token: stock, id: 0n, amount: parseUnits('25', 18) }, '25 xAAPL', 3600n * hours, 20n, 2n]);
await send(domains, erc721, 'approve', [auction, 7n]);
await send(auction, auctionAbi, 'createLot', [{ standard: STANDARD.ERC721, token: domains, id: 7n, amount: 1n }, 'auction.eth', 3600n * hours, 5n, 1n]);
await send(auction, auctionAbi, 'reserveOwnership', [pool]);
await send(pool, ownable, 'transferOwnership', [auction]);
await send(auction, auctionAbi, 'createLot', [{ standard: STANDARD.Ownership, token: pool, id: 0n, amount: 1n }, 'Lending pool: owner rights', 7200n * hours, 50n, 5n]);

// Formats: Dutch vault shares, sealed contract, batch tickets, a question.
await send(vault, erc20, 'approve', [formats, parseUnits('1000', 18)]);
await send(formats, formatsAbi, 'open', [0, '1,000 tyUSD vault shares', { standard: STANDARD.ERC20, token: vault, id: 0n, amount: parseUnits('1000', 18) }, 3600n * hours, 0n, 120n, 30n]);
await send(formats, formatsAbi, 'reserveOwnership', [router]);
await send(router, ownable, 'transferOwnership', [formats]);
await send(formats, formatsAbi, 'open', [1, 'Fee router: owner rights', { standard: STANDARD.Ownership, token: router, id: 0n, amount: 1n }, 3600n * hours, 1800n, 0n, 40n]);
await send(tickets, erc1155, 'setApprovalForAll', [formats, true]);
await send(formats, formatsAbi, 'open', [2, 'Devcon 2027 passes, 2 per order', { standard: STANDARD.ERC1155, token: tickets, id: 1n, amount: 2n }, 3600n * hours, 0n, 0n, 0n]);
await send(formats, formatsAbi, 'order', [3n, true, 30n, 0n]);
await send(formats, formatsAbi, 'open', [3, 'Will the Omega clear 40 points? | Yes | No', emptyAsset, 86400n, 0n, 0n, 0n]);

console.log(`NEXT_PUBLIC_AUCTION_ADDRESS=${auction}\nNEXT_PUBLIC_FORMATS_ADDRESS=${formats}\nNEXT_PUBLIC_RECEIPTS_ADDRESS=${receipts}\nNEXT_PUBLIC_SEPOLIA_RPC_URL=${rpc}`);
