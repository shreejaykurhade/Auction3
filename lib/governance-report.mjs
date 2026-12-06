// Server-only. Everything the agent's Bloxchain account enforces, read live from the chain: roles and who holds
// them, what each role may do, which targets each guarded function may call, whether each flow is open, the
// account's own transaction history, and the mandates it holds. Served at /api/agent/report and shown on the Agent desk.
import {
  ENGINE_BLOX_EVENTS_ABI, EngineBlox, GUARD_CONTROLLER_OPERATION_TYPES as GO, GuardController, OPERATION_TYPES as SO,
  RUNTIME_RBAC_OPERATION_TYPES as RO, TX_STATUS_NAMES, TxAction, flowReadiness, fromContractValue, getActionsFromBitmap, readInnerOutcomes,
} from '@bloxchain/sdk';
import { ALL_ERROR_ABI } from '@bloxchain/sdk/abi';
import { createPublicClient, decodeAbiParameters, decodeEventLog, http, keccak256, toBytes, toFunctionSelector } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi, displayLotTitle } from './auction.js';
import { formatsAbi } from './formats.js';

export const AGENT_ROLE = keccak256(toBytes('AUCTION3_AGENT'));
export const FORMAT_AGENT_ROLE = keccak256(toBytes('AUCTION3_FORMAT_AGENT'));
export const BID = 'placeBid(uint256,uint128)';
export const MANDATE = 'setMandate(uint256,uint128,uint64)';
const bidSelector = toFunctionSelector(BID);
const mandateSelector = toFunctionSelector(MANDATE);
const actionNames = Object.fromEntries(Object.entries(TxAction).map(([name, value]) => [value, name]));
const errorAbi = [...auctionAbi, ...formatsAbi.filter((item) => item.type === 'error'), ...ALL_ERROR_ABI];
const operationLabels = {
  [GO.CONTROLLER_CONFIG_BATCH]: 'Guard configuration', [GO.CONTROLLER_OPERATION]: 'Guarded call', [GO.NATIVE_TRANSFER]: 'Native transfer',
  [RO.ROLE_CONFIG_BATCH]: 'Role configuration', [SO.OWNERSHIP_TRANSFER]: 'Ownership transfer', [SO.BROADCASTER_UPDATE]: 'Broadcaster update',
  [SO.RECOVERY_UPDATE]: 'Recovery update', [SO.TIMELOCK_UPDATE]: 'Timelock update',
};
const lower = (value) => value?.toLowerCase();
const actionsOf = (bitmap) => getActionsFromBitmap(fromContractValue(bitmap)).map((action) => actionNames[action] ?? String(action));

// The LangGraph format agent's MarketFormats calls, described from their decoded arguments.
const formatCalls = {
  [toFunctionSelector('takeDutch(uint256,uint128)')]: ([id, points]) => ({ market: String(id), points: String(points), text: `Take the Dutch lot on market #${id} at up to ${points} pts` }),
  [toFunctionSelector('commit(uint256,bytes32)')]: ([id]) => ({ market: String(id), text: `Commit a sealed bid on market #${id}` }),
  [toFunctionSelector('reveal(uint256,uint128,bytes32)')]: ([id, points]) => ({ market: String(id), points: String(points), text: `Reveal a ${points}-pt sealed bid on market #${id}` }),
  [toFunctionSelector('order(uint256,bool,uint128,uint256)')]: ([id, sell, points]) => ({ market: String(id), points: String(points), text: `${sell ? 'Sell' : 'Buy'} order at ${points} pts on batch market #${id}` }),
  [toFunctionSelector('pick(uint256,uint8)')]: ([id, outcome]) => ({ market: String(id), text: `Pick outcome ${Number(outcome) + 1} on prediction #${id}` }),
};

/** Decode what a guarded record asked the account to do, in words. */
function describeRecord(params, signatures) {
  try {
    if (params.executionSelector === bidSelector) {
      const [id, amount] = decodeAbiParameters([{ type: 'uint256' }, { type: 'uint128' }], params.executionParams);
      return { kind: 'bid', lot: String(id), points: String(amount), text: `Bid ${amount} pts on lot #${id}` };
    }
    if (params.executionSelector === mandateSelector) {
      const [id, cap, expiry] = decodeAbiParameters([{ type: 'uint256' }, { type: 'uint128' }, { type: 'uint64' }], params.executionParams);
      return { kind: 'mandate', lot: String(id), points: String(cap), expiry: String(expiry), text: cap === 0n ? `Stop the agent on lot #${id} (cap 0)` : `Mandate: up to ${cap} pts on lot #${id}` };
    }
    const format = formatCalls[params.executionSelector];
    if (format) return { kind: 'format', ...format(decodeAbiParameters(formatsAbi.find((item) => item.type === 'function' && toFunctionSelector(item) === params.executionSelector).inputs, params.executionParams)) };
  } catch { /* fall through to the generic label */ }
  const signature = signatures[params.executionSelector];
  return { kind: 'other', text: operationLabels[params.operationType] ?? (signature ? signature.split('(')[0] : 'Account operation') };
}

/**
 * Read the whole governance picture of `account`. `targets` names the contracts the account is meant to call
 * (Auction3, and MarketFormats once the format agent is governed), so the report can say who may call what.
 */
export async function readGovernanceReport({ account, auction, formats, rpc, historyLimit = 30 }) {
  const reader = createPublicClient({ chain: sepolia, transport: http(rpc, { timeout: 20_000, batch: { batchSize: 40, wait: 16 } }) });
  if (await reader.getChainId() !== sepolia.id) return { ok: false, account, reason: 'The configured RPC is not on Sepolia.' };
  const code = await reader.getCode({ address: account });
  if (!code || code === '0x') return { ok: false, account, reason: 'There is no Bloxchain account at this address on the configured chain.' };

  const plain = new GuardController(reader, undefined, account, sepolia);
  const [owner, broadcasters, recovery, timelock, block] = await Promise.all([plain.owner(), plain.getBroadcasters(), plain.getRecovery(), plain.getTimeLockPeriodSec(), reader.getBlock()]);
  // Role-gated views answer a sender that holds a role; read them as the owner (an eth_call, no signature involved).
  const gated = new GuardController(reader, undefined, account, sepolia, owner);

  const [roleHashes, selectors, pending] = await Promise.all([gated.getSupportedRoles(), gated.getSupportedFunctions(), gated.getPendingTransactions().catch(() => [])]);
  const roles = await Promise.all(roleHashes.map(async (hash) => {
    const [info, wallets, permissions] = await Promise.all([gated.getRole(hash), gated.getAuthorizedWallets(hash).catch(() => []), gated.getActiveRolePermissions(hash).catch(() => [])]);
    return {
      // getRole is typed as an object but the SDK hands back the raw tuple: [name, hash, maxWallets, walletCount, isProtected].
      hash, name: info.roleName ?? info[0], maxWallets: info.maxWallets ?? info[2], protected: info.isProtected ?? info[4],
      wallets: hash === EngineBlox.OWNER_ROLE ? [owner] : hash === EngineBlox.BROADCASTER_ROLE ? broadcasters : hash === EngineBlox.RECOVERY_ROLE ? [recovery] : wallets,
      permissions: permissions.map((permission) => ({ selector: permission.functionSelector ?? permission[0], actions: actionsOf(permission.grantedActionsBitmap ?? permission[1]) })),
    };
  }));
  const functions = await Promise.all(selectors.map(async (selector) => {
    const schema = await gated.getFunctionSchema(selector);
    return {
      selector, signature: schema.functionSignature, operation: schema.operationName, protected: schema.isProtected, actions: actionsOf(schema.supportedActionsBitmap),
      targets: schema.isProtected ? [] : await gated.getFunctionWhitelistTargets(selector).catch(() => []),
    };
  }));
  const signatures = Object.fromEntries(functions.map((fn) => [fn.selector, fn.signature]));
  for (const role of roles) for (const permission of role.permissions) permission.signature = signatures[permission.selector] ?? permission.selector;

  // Is each flow fully wired: schema registered, target whitelisted, signer and broadcaster granted?
  const flowSpecs = [
    { id: 'bid', label: 'The agent places a bid', selector: bidSelector, signer: AGENT_ROLE, targets: [auction] },
    { id: 'mandate', label: 'The owner sets or stops a mandate', selector: mandateSelector, signer: EngineBlox.OWNER_ROLE, targets: [auction] },
    ...(formats ? ['takeDutch(uint256,uint128)', 'commit(uint256,bytes32)', 'reveal(uint256,uint128,bytes32)', 'order(uint256,bool,uint128,uint256)', 'pick(uint256,uint8)']
      .map((signature) => ({ id: signature.split('(')[0], label: `The format agent calls ${signature.split('(')[0]} on MarketFormats`, selector: toFunctionSelector(signature), signer: FORMAT_AGENT_ROLE, targets: [formats], optional: true })) : []),
  ];
  const flows = (await Promise.all(flowSpecs.map(async (spec) => {
    if (spec.optional && !selectors.includes(spec.selector)) return null; // not provisioned for this account
    if (spec.targets.some((target) => !target)) return { id: spec.id, label: spec.label, selector: spec.selector, open: false, missing: [], errors: ['The target contract address is not configured'] };
    try {
      const readiness = await flowReadiness(gated, { selector: spec.selector, targets: spec.targets, accountAddress: account, roles: [
        { role: spec.signer, actions: [TxAction.SIGN_META_REQUEST_AND_APPROVE] },
        { role: EngineBlox.BROADCASTER_ROLE, actions: [TxAction.EXECUTE_META_REQUEST_AND_APPROVE] },
      ] });
      return { id: spec.id, label: spec.label, selector: spec.selector, open: readiness.open, missing: readiness.missing, errors: readiness.errors };
    } catch (error) {
      return { id: spec.id, label: spec.label, selector: spec.selector, open: false, missing: [], errors: [error.shortMessage ?? error.message] };
    }
  }))).filter(Boolean);

  // The account's own record of every request, joined with the Sepolia transaction that settled it.
  const records = (await gated.getTransactionHistory(1n, 1_000_000n).catch(() => [])).slice(-historyLimit);
  const logs = await reader.getLogs({ address: account, fromBlock: block.number > 45_000n ? block.number - 45_000n : 0n, toBlock: block.number })
    .catch(() => reader.getLogs({ address: account, fromBlock: block.number - 5_000n, toBlock: block.number }).catch(() => []));
  const settledBy = {};
  for (const log of logs) {
    try {
      const { eventName, args } = decodeEventLog({ abi: ENGINE_BLOX_EVENTS_ABI, data: log.data, topics: log.topics });
      if (eventName === 'TransactionEvent') settledBy[String(args.txId)] = { hash: log.transactionHash, block: log.blockNumber };
    } catch { /* not an EngineBlox event */ }
  }
  const failures = Object.fromEntries(readInnerOutcomes(logs, { address: account, abi: errorAbi }).filter((outcome) => outcome.failure).map((outcome) => [String(outcome.txId), outcome.failure.errorName]));
  const blocks = [...new Set(Object.values(settledBy).map((entry) => entry.block))];
  const times = Object.fromEntries(await Promise.all(blocks.map(async (number) => [String(number), (await reader.getBlock({ blockNumber: number })).timestamp])));
  const holders = {};
  for (const role of roles) for (const wallet of role.wallets) (holders[lower(wallet)] ??= []).push(role.name);
  const history = records.reverse().map((record) => {
    const settled = settledBy[String(record.txId)];
    return {
      txId: record.txId, status: TX_STATUS_NAMES[record.status] ?? String(record.status), requester: record.params.requester, requesterRoles: holders[lower(record.params.requester)] ?? [],
      target: record.params.target, operation: operationLabels[record.params.operationType] ?? null, ...describeRecord(record.params, signatures),
      reason: failures[String(record.txId)] ?? null, hash: settled?.hash ?? null, time: settled ? times[String(settled.block)] : null,
    };
  });

  // Mandates the account holds on recent lots, as Auction3 itself stores them.
  const count = auction ? await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'count' }).catch(() => 0n) : 0n;
  const ids = Array.from({ length: Number(count > 12n ? 12n : count) }, (_, index) => count - BigInt(index));
  const lots = await Promise.all(ids.map(async (id) => {
    const [lot, [cap, expiry]] = await Promise.all([
      reader.readContract({ address: auction, abi: auctionAbi, functionName: 'getLot', args: [id] }),
      reader.readContract({ address: auction, abi: auctionAbi, functionName: 'mandates', args: [id, account] }),
    ]);
    return { lot: id, title: displayLotTitle(lot.title), cap, expiry, live: cap > 0n && expiry > block.timestamp, high: lot.high, leading: lower(lot.leader) === lower(account), closed: lot.closed, end: lot.end };
  }));

  return {
    ok: true, chainId: sepolia.id, account, auction, formats: formats ?? null, block: block.number, readAt: block.timestamp,
    owner, broadcasters, recovery, timelock, pending,
    agents: roles.find((role) => role.hash === AGENT_ROLE)?.wallets ?? [],
    formatAgents: roles.find((role) => role.hash === FORMAT_AGENT_ROLE)?.wallets ?? [],
    roles, functions, flows, history, mandates: lots.filter((lot) => lot.cap > 0n || lot.leading),
  };
}
