// x402 (v2) for agent bids. A bid is a paid resource: asking for it answers 402 with PAYMENT-REQUIRED, the agent pays
// by sending the placeBid call itself (0 Sepolia ETH, only gas), then retries with PAYMENT-SIGNATURE carrying the
// transaction hash. The server checks that transaction onchain and answers 200 with PAYMENT-RESPONSE.
// Bids are counted in points on Auction3, so the payment amount is always "0": the agent only pays the gas.
import { decodeEventLog, isAddress, isHash, parseAbi } from 'viem';

export const X402_VERSION = 2;
export const NETWORK = 'eip155:11155111';
export const NATIVE = '0x0000000000000000000000000000000000000000';
export const SCHEME = 'onchain-call';
export const HEADERS = { required: 'PAYMENT-REQUIRED', signature: 'PAYMENT-SIGNATURE', response: 'PAYMENT-RESPONSE' };
const TIMEOUT_SECONDS = 180;
const bidEvent = parseAbi(['event BidAccepted(uint256 indexed id,address indexed bidder,uint128 amount)']);

const json = (value) => JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
export const encodeHeader = (value) => Buffer.from(json(value)).toString('base64');
export function decodeHeader(text) {
  if (!text) return null;
  try { return JSON.parse(Buffer.from(String(text), 'base64').toString('utf8')); } catch { return null; }
}

/** What the agent must pay for one bid: call placeBid(lot, amount) on the auction, with 0 Sepolia ETH attached. */
export function bidRequirement({ auction, lot, amount }) {
  return {
    scheme: SCHEME,
    network: NETWORK,
    amount: '0',
    asset: NATIVE,
    payTo: auction,
    maxTimeoutSeconds: TIMEOUT_SECONDS,
    extra: {
      paymentFlow: 'upfront',
      assetTransferMethod: 'contract-call',
      call: { to: auction, function: 'placeBid(uint256,uint128)', args: [String(lot), String(amount)], value: '0' },
      note: 'Bids are in points. The payment is 0 Sepolia ETH; the payer only pays gas.',
    },
  };
}

export function paymentRequired({ url, auction, lot, amount, error }) {
  return {
    x402Version: X402_VERSION,
    ...(error ? { error } : {}),
    resource: { url, description: `A bid of ${amount} points on Auction3 lot #${lot}`, mimeType: 'application/json', serviceName: 'Auction3 bids', tags: ['auction', 'bid'] },
    accepts: [bidRequirement({ auction, lot, amount })],
  };
}

/**
 * Check a payment for a bid onchain: the transaction succeeded, carried 0 Sepolia ETH, and the auction emitted
 * BidAccepted for this lot, this bidder and this amount. Returns the settlement, or { success: false, errorReason }.
 */
export async function verifyBidPayment({ reader, auction, lot, amount, bidder, payment }) {
  const fail = (errorReason) => ({ success: false, errorReason, network: NETWORK, transaction: payment?.payload?.transaction ?? '' });
  if (!payment || payment.x402Version !== X402_VERSION) return fail('invalid_x402_version');
  const accepted = payment.accepted ?? {};
  if (accepted.scheme !== SCHEME || accepted.network !== NETWORK) return fail('unsupported_scheme');
  if (accepted.amount !== '0' || String(accepted.payTo).toLowerCase() !== auction.toLowerCase()) return fail('invalid_payment_requirements');
  const hash = payment.payload?.transaction;
  const payer = payment.payload?.payer;
  if (!isHash(hash ?? '') || !isAddress(payer ?? '')) return fail('invalid_payload');
  if (payer.toLowerCase() !== bidder.toLowerCase()) return fail('payer_mismatch');
  const [receipt, tx] = await Promise.all([reader.getTransactionReceipt({ hash }), reader.getTransaction({ hash })]).catch(() => [null, null]);
  if (!receipt || !tx) return fail('transaction_not_found');
  if (receipt.status !== 'success') return fail('transaction_failed');
  if (tx.value !== 0n) return fail('payment_must_be_zero');
  const block = await reader.getBlock({ blockNumber: receipt.blockNumber });
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (now - block.timestamp > BigInt(TIMEOUT_SECONDS) * 10n) return fail('payment_expired');
  const bid = receipt.logs.filter((log) => log.address.toLowerCase() === auction.toLowerCase()).map((log) => {
    try { return decodeEventLog({ abi: bidEvent, data: log.data, topics: log.topics }).args; } catch { return null; }
  }).find((args) => args && args.id === BigInt(lot) && args.bidder.toLowerCase() === bidder.toLowerCase() && args.amount === BigInt(amount));
  if (!bid) return fail('bid_not_in_transaction');
  return { success: true, payer: bidder, transaction: hash, network: NETWORK, amount: '0', gasUsed: receipt.gasUsed.toString(), blockNumber: receipt.blockNumber.toString() };
}

/**
 * The agent's side of x402 for one bid. Asks for the bid, refuses anything that would cost more than 0 Sepolia ETH or
 * call anything but the bid it asked for, pays with `pay()` (which sends placeBid and returns the tx hash), then
 * retries with the proof. Returns { requirement, payment, settlement, body }.
 */
export async function payForBid({ url, auction, lot, amount, payer, pay, fetcher = fetch }) {
  const first = await fetcher(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
  if (first.status !== 402) throw new Error(`Expected 402 Payment Required for the bid, got ${first.status}.`);
  const required = decodeHeader(first.headers.get(HEADERS.required));
  const requirement = required?.accepts?.find((entry) => entry.scheme === SCHEME && entry.network === NETWORK);
  if (!requirement) throw new Error('The auction offered no payment method the agent supports.');
  const { call } = requirement.extra ?? {};
  if (requirement.amount !== '0' || requirement.asset !== NATIVE || call?.value !== '0') throw new Error('Refused: the agent only pays 0 Sepolia ETH (gas only) for a bid.');
  if (String(call?.to).toLowerCase() !== auction.toLowerCase() || call.function !== 'placeBid(uint256,uint128)' || call.args?.[0] !== String(lot) || call.args?.[1] !== String(amount)) {
    throw new Error('Refused: the payment asked for a different call than the bid the agent chose.');
  }
  const transaction = await pay(requirement);
  const payment = { x402Version: X402_VERSION, resource: required.resource, accepted: requirement, payload: { transaction, payer } };
  const second = await fetcher(url, { headers: { accept: 'application/json', [HEADERS.signature]: encodeHeader(payment) }, cache: 'no-store' });
  const settlement = decodeHeader(second.headers.get(HEADERS.response));
  const body = await second.json().catch(() => null);
  if (second.status !== 200 || !settlement?.success) throw new Error(`The auction did not accept the payment: ${settlement?.errorReason ?? body?.reason ?? second.status}`);
  return { requirement, payment, settlement, body };
}
