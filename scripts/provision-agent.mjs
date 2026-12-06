// Provision a Bloxchain BasicAccount as a governed Auction3 buyer, end to end, idempotently.
// node --env-file=.env.local scripts/provision-agent.mjs [--list-lot] [--formats]
// Needs: DEPLOYER_PRIVATE_KEY (funded; also the account's broadcaster), BLOX_OWNER_PRIVATE_KEY,
//        BLOX_RECOVERY_PRIVATE_KEY, AGENT_PRIVATE_KEY, SEPOLIA_RPC_URL, NEXT_PUBLIC_AUCTION_ADDRESS.
// --formats also gives the LangGraph format agent (FORMAT_AGENT_PRIVATE_KEY) its own role, limited to the
//        MarketFormats trading calls on NEXT_PUBLIC_FORMATS_ADDRESS.
// State (account, collection, lot ids) is written to .agent-state.json (git-ignored).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import official from '@bloxchain/contracts/official-deployed-addresses.json' with { type: 'json' };
import {
  BasicFactory, EngineBlox, GuardController, MetaTransactionSigner, RuntimeRBAC, TxAction,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as G, GUARD_CONTROLLER_OPERATION_TYPES as GO,
  RUNTIME_RBAC_FUNCTION_SELECTORS as R, RUNTIME_RBAC_OPERATION_TYPES as RO,
  basicFactorySendGasLimit, createBitmapFromActions, encodeAddFunctionToRole, encodeAddTargetToWhitelist,
  encodeAddWallet, encodeCreateRole, encodeRegisterFunction, flowReadiness, formatFlowReadiness,
  getOfficialBasicMint, guardConfigBatchExecutionParams, readInnerOutcomes, resolveOfficialNetwork,
  roleConfigBatchExecutionParams, toContractValue,
} from '@bloxchain/sdk';
import { GuardConfigActionType } from '@bloxchain/sdk';
import { RoleConfigActionType } from '@bloxchain/sdk';
import { createPublicClient, createWalletClient, encodeFunctionData, formatEther, http, keccak256, parseAbi, parseEther, toBytes, toFunctionSelector } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi } from '../lib/auction.js';
import { compileContracts } from '../lib/compile.mjs';

const env = process.env;
for (const name of ['DEPLOYER_PRIVATE_KEY', 'BLOX_OWNER_PRIVATE_KEY', 'BLOX_RECOVERY_PRIVATE_KEY', 'AGENT_PRIVATE_KEY', 'SEPOLIA_RPC_URL', 'NEXT_PUBLIC_AUCTION_ADDRESS']) if (!env[name]) throw new Error(`Set ${name}`);
const auction = env.NEXT_PUBLIC_AUCTION_ADDRESS.trim();
const transport = http(env.SEPOLIA_RPC_URL, { timeout: Number(env.RPC_TIMEOUT_MS ?? 60_000) });
const reader = createPublicClient({ chain: sepolia, transport });
const deployer = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY);
const owner = privateKeyToAccount(env.BLOX_OWNER_PRIVATE_KEY);
const recovery = privateKeyToAccount(env.BLOX_RECOVERY_PRIVATE_KEY);
const agent = privateKeyToAccount(env.AGENT_PRIVATE_KEY);
// Inner budgets are signed into each meta-tx. Glamsterdam reprices storage writes, so they are generous; unused gas is not charged.
const CONFIG_GAS = BigInt(env.CONFIG_INNER_GAS ?? 12_000_000);
const MANDATE_GAS = BigInt(env.MANDATE_INNER_GAS ?? 1_500_000);
const OUTER_GAS = 4_000_000n;
const wallet = (account) => createWalletClient({ chain: sepolia, transport, account });
const network = resolveOfficialNetwork(official, sepolia.id);
const defs = { guard: network.contracts.GuardControllerDefinitions.address, rbac: network.contracts.RuntimeRBACDefinitions.address };
// AGENT_STATE_FILE keeps a second account's state apart (e.g. BLOX_INDEX=1 AGENT_STATE_FILE=.agent-state-b.json).
const stateFile = new URL(`../${env.AGENT_STATE_FILE ?? '.agent-state.json'}`, import.meta.url);
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {};
const save = () => writeFileSync(stateFile, JSON.stringify(state, null, 2));
const step = (text) => console.log(`\n▶ ${text}`);

async function send(account, request) {
  const hash = await wallet(account).sendTransaction({ ...request, value: request.value ?? 0n });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`Reverted: ${hash}`);
  return receipt;
}
async function call(account, address, abi, functionName, args) {
  // Retry the dry run: right after the previous receipt, a load-balanced RPC may answer from a node a block behind
  // (e.g. createLot seeing no approval yet). A real revert still fails after the last attempt.
  let request;
  for (let attempt = 0; !request; attempt++) {
    try { ({ request } = await reader.simulateContract({ account, address, abi, functionName, args })); }
    catch (error) {
      if (attempt >= 6) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  const hash = await wallet(account).writeContract(request);
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted: ${hash}`);
  console.log(`  ${functionName} ✓ ${hash}`);
  return receipt;
}

// 1. Gas for the other test keys (Sepolia gas is cheap; amounts are tiny).
step('Funding test keys');
console.log(`  deployer/broadcaster ${deployer.address}: ${formatEther(await reader.getBalance({ address: deployer.address }))} ETH`);
for (const target of [owner.address, privateKeyToAccount(env.FORMAT_AGENT_PRIVATE_KEY ?? env.AGENT_PRIVATE_KEY).address]) {
  if (await reader.getBalance({ address: target }) < parseEther('0.002')) {
    const receipt = await send(deployer, { to: target, value: parseEther('0.004') });
    console.log(`  funded ${target} ✓ ${receipt.transactionHash}`);
  } else console.log(`  ${target} already funded`);
}

// 2. Mint the BasicAccount through the official factory (owner must send it).
step('BasicAccount');
// Sepolia runs Glamsterdam: the 2^24 per-tx cap is gone and a mint takes ~77M gas. Use the SDK's per-network limit.
const mintGas = basicFactorySendGasLimit(network);
const factoryAddress = getOfficialBasicMint(network).factory;
const factory = new BasicFactory(reader, wallet(owner), factoryAddress, sepolia, mintGas);
const index = BigInt(env.BLOX_INDEX ?? '0');
const account = await factory.predictClone({ deployer: owner.address, initialOwner: owner.address, index });
if ((await reader.getCode({ address: account }))?.length > 2) console.log(`  exists at ${account}`);
else {
  // Sent directly: public RPCs cap eth_call near 50M gas, so the SDK's dry run of a ~77M-gas mint always fails.
  const data = encodeFunctionData({ abi: parseAbi(['function cloneBloxDeterministic(address,address,address,uint256,uint256,bytes32) returns (address)']), functionName: 'cloneBloxDeterministic',
    args: [owner.address, deployer.address, recovery.address, 86_400n, index, `0x${'0'.repeat(64)}`] });
  const hash = await wallet(owner).sendTransaction({ account: owner, to: factoryAddress, data, gas: mintGas });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || (await reader.getCode({ address: account }))?.length <= 2) throw new Error(`Mint failed: ${hash} (gas used ${receipt.gasUsed})`);
  console.log(`  minted ${account} ✓ ${hash} (gas used ${receipt.gasUsed})`);
}
state.account = account; save();

const asOwner = new GuardController(reader, wallet(owner), account, sepolia);
const asBroadcaster = new GuardController(reader, wallet(deployer), account, sepolia);
const rbacAsBroadcaster = new RuntimeRBAC(reader, wallet(deployer), account, sepolia);
const ownerSigner = new MetaTransactionSigner(reader, wallet(owner), account, sepolia);
const BID = { signature: 'placeBid(uint256,uint128)', name: 'AUCTION3_BID' };
const MANDATE = { signature: 'setMandate(uint256,uint128,uint64)', name: 'AUCTION3_MANDATE' };
const bidSelector = toFunctionSelector(BID.signature);
const mandateSelector = toFunctionSelector(MANDATE.signature);
const agentRole = keccak256(toBytes('AUCTION3_AGENT'));
// --formats: a second agent role for the LangGraph format agent, holding only the MarketFormats trading calls.
const withFormats = process.argv.includes('--formats');
const formatsAddress = env.NEXT_PUBLIC_FORMATS_ADDRESS?.trim();
if (withFormats && (!formatsAddress || !env.FORMAT_AGENT_PRIVATE_KEY)) throw new Error('--formats needs NEXT_PUBLIC_FORMATS_ADDRESS and FORMAT_AGENT_PRIVATE_KEY');
const FORMAT_FNS = ['takeDutch(uint256,uint128)', 'commit(uint256,bytes32)', 'reveal(uint256,uint128,bytes32)', 'order(uint256,bool,uint128,uint256)', 'pick(uint256,uint8)']
  .map((signature) => ({ signature, name: `FORMATS_${signature.split('(')[0].toUpperCase()}` }));
const formatSelectors = FORMAT_FNS.map((fn) => toFunctionSelector(fn.signature));
const formatRole = keccak256(toBytes('AUCTION3_FORMAT_AGENT'));
const formatAgent = withFormats ? privateKeyToAccount(env.FORMAT_AGENT_PRIVATE_KEY) : null;
if (formatAgent && formatAgent.address === agent.address) throw new Error('Use a separate key for the format agent');

async function assertCompleted(tx, label) {
  const receipt = await reader.waitForTransactionReceipt({ hash: tx.hash });
  if (receipt.status !== 'success') throw new Error(`${label}: outer transaction reverted ${tx.hash}`);
  const outcomes = readInnerOutcomes(receipt);
  console.log(`  ${label} ✓ ${tx.hash} inner=${outcomes.map((o) => o.statusName).join(',') || 'none'}`);
  if (!outcomes.some((o) => o.statusName === 'COMPLETED')) throw new Error(`${label}: no COMPLETED inner record`);
}

// Owner signs an account-config batch; the broadcaster submits it.
async function configBatch(kind, actions) {
  const guard = kind === 'guard';
  const params = guard ? guardConfigBatchExecutionParams(reader, defs.guard, actions) : roleConfigBatchExecutionParams(reader, defs.rbac, actions);
  const metaParams = await asOwner.createMetaTxParams(account, guard ? G.GUARD_CONFIG_BATCH_META_SELECTOR : R.ROLE_CONFIG_BATCH_META_SELECTOR, TxAction.SIGN_META_REQUEST_AND_APPROVE, 3600n, 0n, owner.address);
  const unsigned = await asOwner.generateUnsignedMetaTransactionForNew(owner.address, account, 0n, CONFIG_GAS, guard ? GO.CONTROLLER_CONFIG_BATCH : RO.ROLE_CONFIG_BATCH, guard ? G.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR : R.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, params, metaParams);
  const signed = await ownerSigner.signMetaTransactionWithWallet(unsigned);
  const tx = guard ? await asBroadcaster.guardConfigBatchRequestAndApprove(signed, { from: deployer.address, gas: CONFIG_GAS + OUTER_GAS }) : await rbacAsBroadcaster.roleConfigBatchRequestAndApprove(signed, { from: deployer.address, gas: CONFIG_GAS + OUTER_GAS });
  await assertCompleted(tx, `${kind} batch`);
}

// 3. Guard batch: register placeBid + setMandate schemas and whitelist Auction3 for both
//    (and, with --formats, the MarketFormats trading calls, whitelisted for MarketFormats only).
step('Guard: schemas and whitelist');
const functions = await asOwner.getSupportedFunctions(owner.address);
const guardActions = [];
const metaActions = [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE];
for (const [fn, target] of [[BID, auction], [MANDATE, auction], ...(withFormats ? FORMAT_FNS.map((fn) => [fn, formatsAddress]) : [])]) {
  const selector = toFunctionSelector(fn.signature);
  if (!functions.includes(selector)) guardActions.push({ actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(reader, defs.guard, fn.signature, fn.name, metaActions) });
  const targets = functions.includes(selector) ? await asOwner.getFunctionWhitelistTargets(selector, owner.address) : [];
  if (!targets.map((t) => t.toLowerCase()).includes(target.toLowerCase())) guardActions.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(reader, defs.guard, selector, target) });
}
if (guardActions.length) await configBatch('guard', guardActions); else console.log('  already configured');

// 4. Role batch: agent role signs bids; owner signs mandates; broadcaster executes both.
step('Roles: agent, owner, broadcaster grants');
const roles = await asOwner.getSupportedRoles(owner.address);
const held = async (role, selector) => (await asOwner.getActiveRolePermissions(role, owner.address).catch(() => [])).some((p) => (p.functionSelector ?? p[0]) === selector);
const grant = (role, selector, actions) => ({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(reader, defs.rbac, role, { functionSelector: selector, grantedActionsBitmap: toContractValue(createBitmapFromActions(actions)) }) });
const roleActions = [];
if (!roles.includes(agentRole)) roleActions.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(reader, defs.rbac, 'AUCTION3_AGENT', 1n) });
const agentWallets = roles.includes(agentRole) ? await asOwner.getAuthorizedWallets(agentRole, owner.address) : [];
if (!agentWallets.map((w) => w.toLowerCase()).includes(agent.address.toLowerCase())) roleActions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(reader, defs.rbac, agentRole, agent.address) });
if (!roles.includes(agentRole) || !await held(agentRole, bidSelector)) roleActions.push(grant(agentRole, bidSelector, [TxAction.SIGN_META_REQUEST_AND_APPROVE]));
// EngineBlox checks the signer on the handler too (requestAndApproveExecution), not only on placeBid.
const handlerSelector = G.REQUEST_AND_APPROVE_EXECUTION_SELECTOR;
if (!roles.includes(agentRole) || !await held(agentRole, handlerSelector)) roleActions.push(grant(agentRole, handlerSelector, [TxAction.SIGN_META_REQUEST_AND_APPROVE]));
if (!await held(EngineBlox.OWNER_ROLE, mandateSelector)) roleActions.push(grant(EngineBlox.OWNER_ROLE, mandateSelector, [TxAction.SIGN_META_REQUEST_AND_APPROVE]));
for (const selector of [bidSelector, mandateSelector]) if (!await held(EngineBlox.BROADCASTER_ROLE, selector)) roleActions.push(grant(EngineBlox.BROADCASTER_ROLE, selector, [TxAction.EXECUTE_META_REQUEST_AND_APPROVE]));
if (withFormats) {
  if (!roles.includes(formatRole)) roleActions.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(reader, defs.rbac, 'AUCTION3_FORMAT_AGENT', 1n) });
  const formatWallets = roles.includes(formatRole) ? await asOwner.getAuthorizedWallets(formatRole, owner.address) : [];
  if (!formatWallets.map((w) => w.toLowerCase()).includes(formatAgent.address.toLowerCase())) roleActions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(reader, defs.rbac, formatRole, formatAgent.address) });
  for (const selector of [...formatSelectors, handlerSelector]) if (!roles.includes(formatRole) || !await held(formatRole, selector)) roleActions.push(grant(formatRole, selector, [TxAction.SIGN_META_REQUEST_AND_APPROVE]));
  for (const selector of formatSelectors) if (!await held(EngineBlox.BROADCASTER_ROLE, selector)) roleActions.push(grant(EngineBlox.BROADCASTER_ROLE, selector, [TxAction.EXECUTE_META_REQUEST_AND_APPROVE]));
}
if (roleActions.length) await configBatch('role', roleActions); else console.log('  already configured');

// 5. Readiness: the SDK names any missing row.
step('Flow readiness');
const flowChecks = [[bidSelector, agentRole, auction], [mandateSelector, EngineBlox.OWNER_ROLE, auction], ...(withFormats ? formatSelectors.map((selector) => [selector, formatRole, formatsAddress]) : [])];
for (const [selector, signer, target] of flowChecks) {
  const readiness = await flowReadiness(asOwner, { selector, targets: [target], accountAddress: account, roles: [
    { role: signer, actions: [TxAction.SIGN_META_REQUEST_AND_APPROVE] },
    { role: EngineBlox.BROADCASTER_ROLE, actions: [TxAction.EXECUTE_META_REQUEST_AND_APPROVE] },
  ] });
  console.log(formatFlowReadiness(readiness));
  if (!readiness.open) throw new Error('Flow not open');
}
if (!await held(agentRole, handlerSelector)) throw new Error('The agent role cannot sign requestAndApproveExecution');
console.log('  agent role may sign requestAndApproveExecution ✓');
if (withFormats) {
  if (!await held(formatRole, handlerSelector)) throw new Error('The format agent role cannot sign requestAndApproveExecution');
  console.log(`  format agent role (${formatAgent.address}) may sign requestAndApproveExecution ✓`);
}

// 6. Optional: a fresh Cabinet collection and an open lot for the agent to bid on.
if (process.argv.includes('--list-lot')) {
  step('Seller lists a Cabinet lot on Auction3');
  if (!state.collection) {
    const artifact = compileContracts(['FounderPass'])['FounderPass.sol'].FounderPass;
    const receipt = await send(deployer, { data: `0x${artifact.evm.bytecode.object}` });
    state.collection = receipt.contractAddress; state.nextToken = 1; save();
    console.log(`  Cabinet collection ${state.collection} ✓`);
  }
  const tokenId = BigInt(state.nextToken);
  const nft = [{ type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [] }];
  await call(deployer, state.collection, nft, 'approve', [auction, tokenId]);
  const titles = ['Ammonite Spiral', 'Trilobite Shield', 'Amber Insect Inclusion', 'Petrified Wood Cross-Section', 'Fossil Fern Impression', 'Brass Surveyor Compass', 'Enamel Pocket Watch', 'Celestial Brass Astrolabe', 'Blue Porcelain Apothecary Jar', 'Mechanical Typewriter Key Set'];
  const receipt = await call(deployer, auction, auctionAbi, 'createLot', [{ standard: 0, token: state.collection, id: tokenId, amount: 1n }, titles[Number(tokenId) - 1], BigInt(env.LOT_SECONDS ?? '900'), 5n, 1n]);
  const id = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'count', blockNumber: receipt.blockNumber });
  state.lot = String(id); state.nextToken = Number(tokenId) + 1; save();
  console.log(`  lot #${id} is live for ${env.LOT_SECONDS ?? 900}s`);
}

// 7. Mandate: the owner authorises the account to bid up to AGENT_CAP on the lot, executed by the account itself.
const lotId = BigInt(env.AUCTION_ID ?? state.lot ?? '0');
if (lotId > 0n) {
  step(`Mandate for lot #${lotId}`);
  const cap = BigInt(env.AGENT_CAP ?? '25');
  const expiry = BigInt(Math.floor(Date.now() / 1000) + Number(env.MANDATE_SECONDS ?? 86_400));
  const [currentCap, currentExpiry] = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'mandates', args: [lotId, account] });
  if (currentCap === cap && currentExpiry > BigInt(Math.floor(Date.now() / 1000)) + 3600n) console.log(`  already set: cap ${cap}`);
  else {
    const calldata = encodeFunctionData({ abi: auctionAbi, functionName: 'setMandate', args: [lotId, cap, expiry] });
    const metaParams = await asOwner.createMetaTxParams(account, G.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, TxAction.SIGN_META_REQUEST_AND_APPROVE, 3600n, 0n, owner.address);
    const unsigned = await asOwner.generateUnsignedMetaTransactionForNew(owner.address, auction, 0n, MANDATE_GAS, keccak256(toBytes(MANDATE.name)), mandateSelector, `0x${calldata.slice(10)}`, metaParams);
    const signed = await ownerSigner.signMetaTransactionWithWallet(unsigned);
    await assertCompleted(await asBroadcaster.requestAndApproveExecution(signed, { from: deployer.address, gas: MANDATE_GAS + OUTER_GAS }), 'setMandate');
    // Public RPCs load-balance across nodes; a read right after the receipt can come from one a block behind.
    let savedCap = 0n;
    for (let attempt = 0; attempt < 6 && savedCap !== cap; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 3000));
      [savedCap] = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'mandates', args: [lotId, account] });
    }
    if (savedCap !== cap) throw new Error('Mandate not recorded');
  }
}

console.log(`\nBLOXCHAIN_ACCOUNT=${account}\nAUCTION_ID=${state.lot ?? ''}\nagent signer ${agent.address} · broadcaster ${deployer.address}`);
