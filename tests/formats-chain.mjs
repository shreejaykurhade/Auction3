// Run against a local EVM on 127.0.0.1:18545 (chain id 1337, unlocked accounts, evm_increaseTime).
import assert from 'node:assert/strict';
import { createPublicClient, createWalletClient, defineChain, encodeFunctionData, http, parseAbi } from 'viem';
import { compileContracts } from '../lib/compile.mjs';
import { formatsAbi, sealedCommitment } from '../lib/formats.js';

const chain = defineChain({ id: 1337, name: 'Local EVM', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1:18545'] } } });
const reader = createPublicClient({ chain, transport: http() });
const wallet = createWalletClient({ chain, transport: http() });
const [seller, alice, bob, carol, dave] = await wallet.getAddresses();

const contracts = compileContracts(['MarketFormats'], { evmVersion: 'shanghai', extra: { 'OwnedToken.sol': `// SPDX-License-Identifier: MIT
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
  }` } });

async function deploy(file, name) {
  const artifact = contracts[file][name];
  const hash = await wallet.request({ method: 'eth_sendTransaction', params: [{ from: seller, data: `0x${artifact.evm.bytecode.object}`, value: '0x0', gas: '0x700000' }] });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
  return receipt.contractAddress;
}
const market = await deploy('MarketFormats.sol', 'MarketFormats');
const token = await deploy('OwnedToken.sol', 'OwnedToken');
const tokenAbi = parseAbi(['function mint(uint256 id)', 'function approve(address to,uint256 id)', 'function ownerOf(uint256 id) view returns (address)']);

async function send(from, functionName, args, to = market, abi = formatsAbi) {
  const data = encodeFunctionData({ abi, functionName, args });
  const hash = await wallet.request({ method: 'eth_sendTransaction', params: [{ from, to, data, value: '0x0', gas: '0x200000' }] });
  assert.equal((await reader.waitForTransactionReceipt({ hash })).status, 'success', `${functionName} reverted`);
}
const reject = (account, functionName, args) => assert.rejects(reader.simulateContract({ account, address: market, abi: formatsAbi, functionName, args }), `${functionName} should revert`);
const read = (functionName, args) => reader.readContract({ address: market, abi: formatsAbi, functionName, args });
const owner = async (id) => (await reader.readContract({ address: token, abi: tokenAbi, functionName: 'ownerOf', args: [id] })).toLowerCase();
async function mintFor(account, id) {
  await send(account, 'mint', [id], token, tokenAbi);
  await send(account, 'approve', [market, id], token, tokenAbi);
}
async function advance(seconds) {
  await reader.request({ method: 'evm_increaseTime', params: [seconds] });
  await reader.request({ method: 'evm_mine', params: [] });
}

// Dutch: price falls linearly from ceiling to floor; first taker wins at the current price.
await mintFor(seller, 1n);
await reject(seller, 'open', [0, 'Bad dutch', token, 1n, 600n, 0n, 10n, 10n]);
await send(seller, 'open', [0, '[Physical] Celestial Brass Astrolabe', token, 1n, 600n, 0n, 100n, 20n]);
assert.equal(await owner(1n), market.toLowerCase());
await advance(300);
const price = await read('dutchPrice', [1n]);
assert.ok(price <= 61n && price >= 55n, `mid-auction price ${price}`);
await reject(seller, 'takeDutch', [1n, 100n]);
await reject(alice, 'takeDutch', [1n, 30n]);
await send(alice, 'takeDutch', [1n, price + 5n]);
assert.equal(await owner(1n), alice.toLowerCase());
assert.equal((await read('getMarket', [1n])).settled, true);
await reject(bob, 'takeDutch', [1n, 100n]);

// Sealed: commit hashes, reveal after close, highest reveal wins; unrevealed bids are ignored.
await mintFor(seller, 2n);
await send(seller, 'open', [1, '[Physical] Enamel Pocket Watch', token, 2n, 600n, 300n, 0n, 10n]);
const salt = (n) => `0x${n.toString(16).padStart(64, '0')}`;
const commitFor = (bidder, points, s) => sealedCommitment({ chainId: 1337, contract: market, id: 2n, bidder, points, salt: s });
await send(alice, 'commit', [2n, commitFor(alice, 40n, salt(1))]);
await send(bob, 'commit', [2n, commitFor(bob, 55n, salt(2))]);
await send(carol, 'commit', [2n, commitFor(carol, 90n, salt(3))]);
await reject(seller, 'commit', [2n, commitFor(seller, 99n, salt(4))]);
await reject(alice, 'reveal', [2n, 40n, salt(1)]);
await advance(601);
await reject(bob, 'reveal', [2n, 56n, salt(2)]);
await send(alice, 'reveal', [2n, 40n, salt(1)]);
await send(bob, 'reveal', [2n, 55n, salt(2)]);
await reject(dave, 'commit', [2n, commitFor(dave, 80n, salt(5))]);
await reject(bob, 'closeAuction', [2n]);
await advance(301);
await reject(carol, 'reveal', [2n, 90n, salt(3)]);
await send(dave, 'closeAuction', [2n]);
assert.equal(await owner(2n), bob.toLowerCase());
assert.equal((await read('getMarket', [2n])).result, 55n);

// Batch: buys sorted high→low, sells low→high; matched pairs clear at the highest matched ask.
await send(seller, 'open', [2, 'Ammonite Spiral editions', token, 0n, 600n, 0n, 0n, 0n]);
for (const [account, id, ask] of [[seller, 10n, 65n], [alice, 11n, 40n], [bob, 12n, 80n]]) {
  await mintFor(account, id);
  await send(account, 'order', [3n, true, ask, id]);
}
for (const [account, bid] of [[carol, 56n], [dave, 92n]]) await send(account, 'order', [3n, false, bid, 0n]);
const [, , , , , extra] = await wallet.getAddresses();
await send(extra, 'order', [3n, false, 78n, 0n]);
await reject(carol, 'order', [3n, false, 99n, 0n]);
const [buys, sells] = await read('getBook', [3n]);
assert.deepEqual(buys.map((o) => o.points), [92n, 78n, 56n]);
assert.deepEqual(sells.map((o) => o.points), [40n, 65n, 80n]);
await advance(601);
await send(carol, 'closeAuction', [3n]);
assert.equal((await read('getMarket', [3n])).result, 65n);
assert.equal(await owner(11n), dave.toLowerCase());
assert.equal(await owner(10n), extra.toLowerCase());
assert.equal(await owner(12n), bob.toLowerCase());

// Prediction: free picks, one per wallet, creator resolves after close.
await reject(seller, 'open', [3, 'Bad | Yes | No', token, 0n, 600n, 0n, 0n, 0n]);
await send(seller, 'open', [3, 'Will the Astrolabe clear above 60 pts? | Yes | No', '0x0000000000000000000000000000000000000000', 0n, 600n, 0n, 0n, 0n]);
await send(alice, 'pick', [4n, 1]);
await send(bob, 'pick', [4n, 2]);
await send(carol, 'pick', [4n, 1]);
await reject(alice, 'pick', [4n, 2]);
await reject(dave, 'pick', [4n, 4]);
assert.deepEqual(await read('getTally', [4n]), [2n, 1n, 0n]);
await reject(seller, 'resolve', [4n, 1]);
await advance(601);
await reject(alice, 'resolve', [4n, 1]);
await send(seller, 'resolve', [4n, 1]);
assert.equal(await read('outcomes', [4n]), 1);
assert.equal(await reader.getBalance({ address: market }), 0n);
console.log('MarketFormats passed: Dutch, sealed-bid, batch clearing, and prediction lifecycles with 0 ETH value.');
