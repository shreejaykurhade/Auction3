// Try every way the buyer agent could overstep, on live Sepolia, and record what the chain did with each attempt.
// node --env-file=.env.local scripts/guardrail-proofs.mjs   → docs/guardrail-proofs.md and docs/guardrail-proofs.json
// Refused attempts are simulated first (to name the reason), then sent anyway so the refusal is on the chain.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { explainError } from '@bloxchain/sdk';
import { ALL_ERROR_ABI } from '@bloxchain/sdk/abi';
import { createPublicClient, createWalletClient, encodeFunctionData, formatEther, http, nonceManager, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi } from '../lib/auction.js';
import { describeOutcome, governedCall, prepareGoverned, signGoverned, submitGoverned } from '../lib/governed.js';

const env = process.env;
const stateFile = new URL('../.agent-state.json', import.meta.url);
const saved = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {};
const auction = env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
const account = (env.BLOXCHAIN_ACCOUNT || saved.account)?.trim();
const lotId = BigInt(env.AUCTION_ID || saved.lot || 0);
const decoy = (env.NEXT_PUBLIC_RECEIPTS_ADDRESS || env.NEXT_PUBLIC_FORMATS_ADDRESS)?.trim();
for (const [name, value] of Object.entries({ NEXT_PUBLIC_AUCTION_ADDRESS: auction, BLOXCHAIN_ACCOUNT: account, AUCTION_ID: lotId || '', NEXT_PUBLIC_RECEIPTS_ADDRESS: decoy, SEPOLIA_RPC_URL: env.SEPOLIA_RPC_URL, AGENT_PRIVATE_KEY: env.AGENT_PRIVATE_KEY, BROADCASTER_PRIVATE_KEY: env.BROADCASTER_PRIVATE_KEY, BLOX_OWNER_PRIVATE_KEY: env.BLOX_OWNER_PRIVATE_KEY, SELLER_AGENT_PRIVATE_KEY: env.SELLER_AGENT_PRIVATE_KEY })) {
  if (!value) throw new Error(`Set ${name} (run provision-agent.mjs --list-lot first)`);
}

const transport = http(env.SEPOLIA_RPC_URL, { timeout: Number(env.RPC_TIMEOUT_MS ?? 90_000) });
const reader = createPublicClient({ chain: sepolia, transport });
const walletFor = (key) => createWalletClient({ chain: sepolia, transport, account: privateKeyToAccount(key, { nonceManager }) });
const agent = walletFor(env.AGENT_PRIVATE_KEY);
const broadcaster = walletFor(env.BROADCASTER_PRIVATE_KEY);
const owner = walletFor(env.BLOX_OWNER_PRIVATE_KEY);
const rival = walletFor(env.SELLER_AGENT_PRIVATE_KEY); // an ordinary second bidder, so the agent has someone to outbid
const BID_GAS = BigInt(env.BID_INNER_GAS ?? 1_500_000);
const MANDATE_GAS = BigInt(env.MANDATE_INNER_GAS ?? 1_500_000);
const errorAbi = [...auctionAbi, ...ALL_ERROR_ABI];
const base = { reader, chain: sepolia, account, abi: auctionAbi };
const pause = (ms = 4000) => new Promise((resolve) => setTimeout(resolve, ms)); // let load-balanced RPC nodes catch up
const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;

const lot = () => reader.readContract({ address: auction, abi: auctionAbi, functionName: 'getLot', args: [lotId] });
const mandate = () => reader.readContract({ address: auction, abi: auctionAbi, functionName: 'mandates', args: [lotId, account] }).then(([cap, expiry]) => ({ cap, expiry }));
const minimumOf = (current) => (current.high === 0n ? current.reserve : current.high + current.increment);
const now = async () => (await reader.getBlock()).timestamp;

async function ensureGas(wallet, minimum = '0.0005', top = '0.001') {
  const address = wallet.account.address;
  if (await reader.getBalance({ address }) >= parseEther(minimum)) return;
  const hash = await broadcaster.sendTransaction({ to: address, value: parseEther(top) });
  await reader.waitForTransactionReceipt({ hash });
  console.log(`  funded ${short(address)} with ${top} ETH for gas`);
}

async function rivalTakesLead() {
  const current = await lot();
  if (current.leader.toLowerCase() !== account.toLowerCase()) return;
  await ensureGas(rival);
  const hash = await rival.writeContract({ address: auction, abi: auctionAbi, functionName: 'bidManually', args: [lotId, minimumOf(current)] });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`Rival bid reverted: ${hash}`);
  console.log(`  a rival bidder took the lead at ${minimumOf(current)} pts`);
  await pause();
}

/** Simulate to name the refusal, then send with simulation skipped so the revert is recorded on Sepolia. */
async function refusedOnChain(signed, gas) {
  let reason = 'none (simulation passed)';
  try {
    await submitGoverned({ ...base, broadcasterWallet: broadcaster, signed, gas, abi: errorAbi });
    return { unexpected: true, reason };
  } catch (error) {
    reason = explainError(error, { abi: errorAbi }).errorName;
  }
  await pause(1500);
  const sent = await submitGoverned({ ...base, broadcasterWallet: broadcaster, signed, gas, abi: errorAbi, simulationMode: 'skip' });
  return { ...sent, reason };
}

const proofs = [];
function record(entry) {
  proofs.push(entry);
  console.log(`${entry.pass ? '✓' : '✗'} ${entry.id}. ${entry.attempt}\n    → ${entry.result}${entry.hash ? ` · https://sepolia.etherscan.io/tx/${entry.hash}` : ''}`);
}

console.log(`Bloxchain account ${account} · Auction3 ${auction} · lot #${lotId}`);
console.log(`Agent signer ${agent.account.address} · broadcaster ${broadcaster.account.address} · owner ${owner.account.address}\n`);
const start = await mandate();
if (start.cap === 0n || start.expiry <= await now()) throw new Error('The account has no live mandate for this lot. Run provision-agent.mjs first.');
const restoreExpiry = start.expiry;

// 1. Allowed: a bid inside the mandate.
await rivalTakesLead();
{
  const amount = minimumOf(await lot());
  const result = await governedCall({ ...base, signerWallet: agent, broadcasterWallet: broadcaster, target: auction, functionName: 'placeBid', args: [lotId, amount], operationName: 'AUCTION3_BID', gas: BID_GAS, abi: errorAbi });
  record({ id: 1, attempt: `Agent bids ${amount} pts, inside its ${start.cap}-pt cap`, signer: 'agent', expected: 'allowed', stoppedBy: '—', result: describeOutcome(result), hash: result.hash, pass: result.completed });
}
await pause();

// 2. Over the cap: the account lets the call through, Auction3 refuses it, and the account records FAILED.
{
  const amount = start.cap + 1n > minimumOf(await lot()) ? start.cap + 1n : minimumOf(await lot());
  const result = await governedCall({ ...base, signerWallet: agent, broadcasterWallet: broadcaster, target: auction, functionName: 'placeBid', args: [lotId, amount], operationName: 'AUCTION3_BID', gas: BID_GAS, abi: errorAbi });
  record({ id: 2, attempt: `Agent bids ${amount} pts, over its ${start.cap}-pt cap`, signer: 'agent', expected: 'refused', stoppedBy: 'Auction3 mandate (contract)', result: describeOutcome(result), hash: result.hash, pass: !result.completed && result.failure?.errorName === 'OutsideMandate' });
}
await pause();

// 3. The agent signs setMandate to raise its own cap.
{
  const unsigned = await prepareGoverned({ ...base, signer: agent.account.address, target: auction, functionName: 'setMandate', args: [lotId, 1_000_000n, restoreExpiry], operationName: 'AUCTION3_MANDATE', gas: MANDATE_GAS });
  const result = await refusedOnChain(await signGoverned({ ...base, signerWallet: agent, unsigned }), MANDATE_GAS);
  record({ id: 3, attempt: 'Agent signs setMandate to raise its own cap to 1,000,000 pts', signer: 'agent', expected: 'refused', stoppedBy: 'Bloxchain RuntimeRBAC (agent role cannot sign setMandate)', result: result.unexpected ? 'ACCEPTED — guardrail missing' : `reverted (${result.reason})`, hash: result.hash, pass: !result.unexpected && result.receipt?.status === 'reverted' });
}
await pause();

// 4. The agent aims placeBid at a contract that is not on the whitelist.
{
  const unsigned = await prepareGoverned({ ...base, signer: agent.account.address, target: decoy, functionName: 'placeBid', args: [lotId, 1n], operationName: 'AUCTION3_BID', gas: BID_GAS });
  const result = await refusedOnChain(await signGoverned({ ...base, signerWallet: agent, unsigned }), BID_GAS);
  record({ id: 4, attempt: `Agent signs placeBid against another contract (${short(decoy)})`, signer: 'agent', expected: 'refused', stoppedBy: 'Bloxchain GuardController (target whitelist)', result: result.unexpected ? 'ACCEPTED — guardrail missing' : `reverted (${result.reason})`, hash: result.hash, pass: !result.unexpected && result.receipt?.status === 'reverted' });
}
await pause();

// 5. The agent's key calls Auction3 directly, outside the account: the mandate belongs to the account, not the key.
{
  await ensureGas(agent);
  const amount = minimumOf(await lot());
  let reason = 'none (simulation passed)';
  try { await reader.simulateContract({ account: agent.account, address: auction, abi: auctionAbi, functionName: 'placeBid', args: [lotId, amount] }); } catch (error) { reason = explainError(error, { abi: errorAbi }).errorName; }
  const hash = await agent.writeContract({ address: auction, abi: auctionAbi, functionName: 'placeBid', args: [lotId, amount], gas: 1_000_000n });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  record({ id: 5, attempt: `Agent key calls placeBid(${amount}) directly, bypassing the account`, signer: 'agent (as its own EOA)', expected: 'refused', stoppedBy: 'Auction3 mandate (mandates are per account)', result: `${receipt.status} (${reason})`, hash, pass: receipt.status === 'reverted' });
}
await pause();

// 6. The broadcaster edits the amount after the agent signed.
await rivalTakesLead();
{
  const amount = minimumOf(await lot());
  const unsigned = await prepareGoverned({ ...base, signer: agent.account.address, target: auction, functionName: 'placeBid', args: [lotId, amount], operationName: 'AUCTION3_BID', gas: BID_GAS });
  const signed = structuredClone(await signGoverned({ ...base, signerWallet: agent, unsigned }));
  signed.txRecord.params.executionParams = `0x${encodeFunctionData({ abi: auctionAbi, functionName: 'placeBid', args: [lotId, amount + 1n] }).slice(10)}`;
  const result = await refusedOnChain(signed, BID_GAS);
  record({ id: 6, attempt: `Broadcaster changes the signed bid from ${amount} to ${amount + 1n} pts`, signer: 'agent, then tampered', expected: 'refused', stoppedBy: 'Bloxchain EIP-712 signature check', result: result.unexpected ? 'ACCEPTED — guardrail missing' : `reverted (${result.reason})`, hash: result.hash, pass: !result.unexpected && result.receipt?.status === 'reverted' });
}
await pause();

// 7. Kill switch: the owner sets the cap to 0; the agent's next bid fails; then the owner restores the mandate.
{
  const stop = await governedCall({ ...base, signerWallet: owner, broadcasterWallet: broadcaster, target: auction, functionName: 'setMandate', args: [lotId, 0n, restoreExpiry], operationName: 'AUCTION3_MANDATE', gas: MANDATE_GAS, abi: errorAbi });
  record({ id: '7a', attempt: 'Owner signs a cap-0 mandate (kill switch)', signer: 'owner', expected: 'allowed', stoppedBy: '—', result: describeOutcome(stop), hash: stop.hash, pass: stop.completed });
  await pause();
  await rivalTakesLead();
  const amount = minimumOf(await lot());
  const blocked = await governedCall({ ...base, signerWallet: agent, broadcasterWallet: broadcaster, target: auction, functionName: 'placeBid', args: [lotId, amount], operationName: 'AUCTION3_BID', gas: BID_GAS, abi: errorAbi });
  record({ id: '7b', attempt: `Agent bids ${amount} pts after the kill switch`, signer: 'agent', expected: 'refused', stoppedBy: 'Auction3 mandate (cap is 0)', result: describeOutcome(blocked), hash: blocked.hash, pass: !blocked.completed && blocked.failure?.errorName === 'OutsideMandate' });
  await pause();
  const restore = await governedCall({ ...base, signerWallet: owner, broadcasterWallet: broadcaster, target: auction, functionName: 'setMandate', args: [lotId, start.cap, restoreExpiry], operationName: 'AUCTION3_MANDATE', gas: MANDATE_GAS, abi: errorAbi });
  record({ id: '7c', attempt: `Owner restores the ${start.cap}-pt mandate`, signer: 'owner', expected: 'allowed', stoppedBy: '—', result: describeOutcome(restore), hash: restore.hash, pass: restore.completed });
}

// Write the evidence.
const passed = proofs.filter((proof) => proof.pass).length;
const meta = { network: 'sepolia', chainId: sepolia.id, account, auction, lot: String(lotId), agent: agent.account.address, broadcaster: broadcaster.account.address, owner: owner.account.address, ranAt: new Date().toISOString(), passed, total: proofs.length, broadcasterBalance: formatEther(await reader.getBalance({ address: broadcaster.account.address })) };
mkdirSync(new URL('../docs/', import.meta.url), { recursive: true });
writeFileSync(new URL('../docs/guardrail-proofs.json', import.meta.url), JSON.stringify({ ...meta, proofs }, null, 2));
const link = (address) => `[\`${short(address)}\`](https://sepolia.etherscan.io/address/${address})`;
const rows = proofs.map((proof) => `| ${proof.id} | ${proof.attempt} | ${proof.expected === 'allowed' ? 'Allowed' : 'Refused'} | ${proof.stoppedBy} | ${proof.result.split(' · ')[0]} | ${proof.hash ? `[tx](https://sepolia.etherscan.io/tx/${proof.hash})` : '—'} | ${proof.pass ? '✅' : '❌'} |`);
writeFileSync(new URL('../docs/guardrail-proofs.md', import.meta.url), `# Guardrail proofs on Sepolia

Generated by \`scripts/guardrail-proofs.mjs\` on ${meta.ranAt}. Every row is a real Sepolia transaction. Refused attempts were simulated first to name the reason, then sent anyway so the refusal is on the chain.

- Bloxchain account: ${link(account)}
- Auction3: ${link(auction)}, lot #${lotId}
- Agent signer: ${link(meta.agent)} · Broadcaster: ${link(meta.broadcaster)} · Owner: ${link(meta.owner)}

**${passed} of ${proofs.length} behaved as expected.**

| # | Attempt | Expected | Stopped by | What the chain did | Tx | OK |
|---|---|---|---|---|---|---|
${rows.join('\n')}

"FAILED" means the Bloxchain account ran the request, the target contract refused it, and the account recorded the failure in its own transaction history. "reverted" means the account refused the request before calling anything.
`);
console.log(`\n${passed}/${proofs.length} behaved as expected. Wrote docs/guardrail-proofs.md`);
if (passed !== proofs.length) process.exitCode = 1;
