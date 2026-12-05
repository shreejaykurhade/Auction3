import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, encodeFunctionData, http, parseAbi } from 'viem';
import { auctionAbi } from '../lib/auction.js';

const chain = defineChain({ id: 1337, name: 'Local EVM', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1:18545'] } } });
const config = { chain, transport: http() };
const reader = createPublicClient(config);
const wallet = createWalletClient(config);
const [seller, operator, buyer, challenger] = await wallet.getAddresses();
const auctionSource = readFileSync(new URL('../contracts/Auction3.sol', import.meta.url), 'utf8');
const result = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: {
  'Auction3.sol': { content: auctionSource },
  'OwnedToken.sol': { content: `// SPDX-License-Identifier: MIT
    pragma solidity ^0.8.24;
    contract OwnedToken {
      mapping(uint256 => address) public ownerOf;
      mapping(uint256 => address) public approved;
      function mint(uint256 id) external { require(ownerOf[id] == address(0)); ownerOf[id] = msg.sender; }
      function approve(address to, uint256 id) external { require(msg.sender == ownerOf[id]); approved[id] = to; }
      function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from && (msg.sender == from || msg.sender == approved[id]));
        delete approved[id]; ownerOf[id] = to;
      }
    }` },
}, settings: { evmVersion: 'shanghai', viaIR: true, optimizer: { enabled: true }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
assert.equal(result.errors?.filter((error) => error.severity === 'error').length ?? 0, 0);

async function deploy(name) {
  const artifact = result.contracts[`${name}.sol`][name];
  const hash = await wallet.request({ method: 'eth_sendTransaction', params: [{ from: seller, data: `0x${artifact.evm.bytecode.object}`, value: '0x0', gas: '0x500000' }] });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
  return receipt.contractAddress;
}
const address = await deploy('Auction3');
const collection = await deploy('OwnedToken');
const tokenAbi = parseAbi(['function mint(uint256 id)', 'function approve(address to,uint256 id)', 'function ownerOf(uint256 id) view returns (address)']);
const lot = (id) => reader.readContract({ address, abi: auctionAbi, functionName: 'getLot', args: [id] });
async function send(account, functionName, args, contract = address, abi = auctionAbi) {
  const data = encodeFunctionData({ abi, functionName, args });
  const hash = await wallet.request({ method: 'eth_sendTransaction', params: [{ from: account, to: contract, data, value: '0x0', gas: '0x100000' }] });
  assert.equal((await reader.waitForTransactionReceipt({ hash })).status, 'success');
  assert.equal((await reader.getTransaction({ hash })).value, 0n);
}
async function reject(account, functionName, args) {
  await assert.rejects(reader.simulateContract({ account, address, abi: auctionAbi, functionName, args }));
}
async function prepare(id) {
  await send(seller, 'mint', [id], collection, tokenAbi);
  await send(seller, 'approve', [address, id], collection, tokenAbi);
  await send(seller, 'createManagedLot', [collection, id, 'Managed lot', 60n, 10n, 2n, operator, 20, 90]);
}
async function ownerOf(id) { return reader.readContract({ address: collection, abi: tokenAbi, functionName: 'ownerOf', args: [id] }); }
const mine = () => reader.request({ method: 'evm_mine' });
async function advance(seconds) {
  await reader.request({ method: 'evm_increaseTime', params: [seconds] });
  await mine();
}

await prepare(1n);
assert.equal((await ownerOf(1n)).toLowerCase(), address.toLowerCase());
assert.equal((await lot(1n)).awaitingStart, true);
await reject(buyer, 'activateLot', [1n]);
await reject(buyer, 'bidManually', [1n, 10n]);
await send(operator, 'activateLot', [1n]);
await reject(operator, 'bidManually', [1n, 10n]);
await reject(seller, 'bidManually', [1n, 10n]);
await reject(buyer, 'bidManually', [1n, 9n]);
await send(buyer, 'bidManually', [1n, 10n]);
await reject(seller, 'cancelLot', [1n]);
await reject(challenger, 'bidManually', [1n, 11n]);
const originalEnd = (await lot(1n)).end;
await advance(45);
await send(challenger, 'bidManually', [1n, 12n]);
assert.ok((await lot(1n)).end > originalEnd);
assert.ok((await lot(1n)).end <= (await lot(1n)).hardEnd);
await reject(buyer, 'settle', [1n]);
await advance(180);
await reject(buyer, 'bidManually', [1n, 14n]);
await send(buyer, 'settle', [1n]);
assert.equal((await ownerOf(1n)).toLowerCase(), challenger.toLowerCase());
assert.equal((await lot(1n)).high, 12n);
await reject(buyer, 'settle', [1n]);

await prepare(2n);
await reject(operator, 'cancelLot', [2n]);
await send(seller, 'cancelLot', [2n]);
assert.equal((await ownerOf(2n)).toLowerCase(), seller.toLowerCase());
assert.equal((await lot(2n)).cancelled, true);
await reject(operator, 'activateLot', [2n]);
console.log('Auction3 lifecycle passed: escrow, delegated start, invalid bids, late extension, zero-value settlement, and cancellation.');
