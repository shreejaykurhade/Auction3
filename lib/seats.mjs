// Agent seats: which operator runs which agent account, recorded onchain by AgentSeats (first come, first served),
// and the check that a request really comes from the operator it names (their signed sign-in message).
import { getAddress, isAddress, parseAbi, verifyMessage, zeroAddress } from 'viem';
import { agentLabel } from './governance.js';
import { OPERATOR_LABEL, SIGN_IN_TTL_MS, signInMessage } from './sign-in.js';

export const seatsAddress = () => {
  const value = process.env.NEXT_PUBLIC_AGENT_SEATS?.trim();
  return value && isAddress(value) ? value : null;
};
export const seatsAbi = parseAbi([
  'function seats() view returns (address[] list, address[] operators)',
  'function agentOf(address) view returns (address)',
  'function claim(address operator) returns (address)',
  'function release(address operator)',
  'error AlreadySeated(address agent)',
  'error NoFreeAgent()',
  'error NotSeated()',
  'error NotAdmin()',
]);

/** Every agent and who holds it: [{ agent, label, operator|null }]. */
export async function readSeats(reader) {
  const address = seatsAddress();
  if (!address) return [];
  const [list, operators] = await reader.readContract({ address, abi: seatsAbi, functionName: 'seats' });
  return list.map((agent, index) => ({ agent: getAddress(agent), label: agentLabel(agent) ?? `Agent ${String.fromCharCode(65 + index)}`, operator: operators[index] === zeroAddress ? null : getAddress(operators[index]) }));
}

export async function seatOf(reader, operator) {
  const address = seatsAddress();
  if (!address) return null;
  const agent = await reader.readContract({ address, abi: seatsAbi, functionName: 'agentOf', args: [operator] });
  return agent === zeroAddress ? null : getAddress(agent);
}

/** The operator a request speaks for, from { account, signedAt, signature } (their agent-operator sign-in). */
export async function verifyOperator(auth) {
  const { account, signedAt, signature } = auth ?? {};
  if (!isAddress(account ?? '') || typeof signedAt !== 'string' || typeof signature !== 'string') throw new Error('Sign in as agent operator first.');
  const age = Date.now() - Date.parse(signedAt);
  if (!(age >= -300_000 && age <= SIGN_IN_TTL_MS)) throw new Error('Your sign-in has expired. Sign in as agent operator again.');
  const valid = await verifyMessage({ address: account, message: signInMessage(OPERATOR_LABEL, account, signedAt), signature }).catch(() => false);
  if (!valid) throw new Error('That sign-in signature is not valid. Sign in as agent operator again.');
  return getAddress(account);
}
