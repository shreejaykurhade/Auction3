// One guarded call from a Bloxchain account: a role holder signs the request (EIP-712), the broadcaster submits it,
// and the account checks role, selector and target before calling through. Used by the agents, the proofs and the relay.
import { GUARD_CONTROLLER_FUNCTION_SELECTORS as G, GuardController, MetaTransactionSigner, TxAction, readInnerOutcomes } from '@bloxchain/sdk';
import { encodeFunctionData, keccak256, toBytes } from 'viem';

export const operationType = (name) => keccak256(toBytes(name));
/** Gas for the account's own bookkeeping, on top of the inner call's signed budget. */
export const OUTER_GAS = 4_000_000n;

/** Build the unsigned meta-transaction for `functionName(args)` on `target`, requested by `signer`. */
export async function prepareGoverned({ reader, chain, account, signer, target, abi, functionName, args, operationName, gas, ttl = 60n }) {
  const guard = new GuardController(reader, undefined, account, chain, signer);
  const calldata = encodeFunctionData({ abi, functionName, args });
  const params = await guard.createMetaTxParams(account, G.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, TxAction.SIGN_META_REQUEST_AND_APPROVE, ttl, 0n, signer);
  return guard.generateUnsignedMetaTransactionForNew(signer, target, 0n, gas, operationType(operationName), calldata.slice(0, 10), `0x${calldata.slice(10)}`, params);
}

/** The EIP-712 payload a browser wallet signs for `unsigned`, with the account's real domain version. */
export function typedDataFor({ reader, chain, account, unsigned }) {
  return new MetaTransactionSigner(reader, undefined, account, chain).buildTypedData(unsigned);
}

/** Attach a signature produced elsewhere (e.g. MetaMask) to an unsigned meta-transaction. */
export function attachSignature({ reader, chain, account, unsigned, signature }) {
  return new MetaTransactionSigner(reader, undefined, account, chain).createSignedMetaTransactionWithSignature(unsigned, signature);
}

/** Submit a signed meta-transaction as the broadcaster and read back what the account recorded. */
export async function submitGoverned({ reader, chain, account, broadcasterWallet, signed, gas, abi, simulationMode }) {
  const guard = new GuardController(reader, broadcasterWallet, account, chain);
  const transaction = await guard.requestAndApproveExecution(signed, { from: broadcasterWallet.account.address, gas: gas + OUTER_GAS, simulationMode });
  const receipt = await reader.waitForTransactionReceipt({ hash: transaction.hash });
  const outcomes = readInnerOutcomes(receipt, { address: account, abi });
  const completed = receipt.status === 'success' && outcomes.some((outcome) => outcome.statusName === 'COMPLETED');
  return { hash: transaction.hash, receipt, outcomes, completed, failure: outcomes.find((outcome) => outcome.failure)?.failure };
}

/** Sign an unsigned meta-transaction with a local wallet client. */
export function signGoverned({ reader, chain, account, signerWallet, unsigned }) {
  return new MetaTransactionSigner(reader, signerWallet, account, chain).signMetaTransactionWithWallet(unsigned);
}

/** Prepare, sign with `signerWallet`, and submit, in one call. */
export async function governedCall({ reader, chain, account, signerWallet, broadcasterWallet, target, abi, functionName, args, operationName, gas, ttl, simulationMode }) {
  const unsigned = await prepareGoverned({ reader, chain, account, signer: signerWallet.account.address, target, abi, functionName, args, operationName, gas, ttl });
  const signed = await signGoverned({ reader, chain, account, signerWallet, unsigned });
  return submitGoverned({ reader, chain, account, broadcasterWallet, signed, gas, abi, simulationMode });
}

/** One line describing an outcome, for logs and proofs. */
export function describeOutcome({ hash, outcomes, failure }) {
  const statuses = outcomes.map((outcome) => outcome.statusName).join(',') || 'no inner record';
  return `${statuses}${failure ? ` (${failure.errorName})` : ''} · ${hash}`;
}
