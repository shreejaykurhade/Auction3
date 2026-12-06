import { createPublicClient, http, isAddress } from 'viem';
import { sepolia } from 'viem/chains';
import { auctionAbi } from '../../../../lib/auction.js';
import { decodeHeader, encodeHeader, HEADERS, paymentRequired, verifyBidPayment } from '../../../../lib/x402.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headersFor = (extra = {}) => ({ 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-expose-headers': `${HEADERS.required}, ${HEADERS.response}`, ...extra });
const reply = (body, status, extra) => new Response(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), { status, headers: headersFor(extra) });

/**
 * x402 resource: one bid on an Auction3 lot. GET /api/x402/bid?lot=3&amount=12&bidder=0x…
 * Without PAYMENT-SIGNATURE it answers 402 with what to pay: the placeBid call itself, 0 Sepolia ETH, gas only.
 * With PAYMENT-SIGNATURE (the transaction hash) it checks the bid onchain and answers 200 with PAYMENT-RESPONSE.
 */
export async function GET(request) {
  const auction = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
  const rpc = process.env.SEPOLIA_RPC_URL?.trim() || process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
  if (!auction || !isAddress(auction) || !rpc) return reply({ ok: false, reason: 'The auction is not configured.' }, 503);
  const url = new URL(request.url);
  const lot = url.searchParams.get('lot') ?? '';
  const amount = url.searchParams.get('amount') ?? '';
  const bidder = url.searchParams.get('bidder') ?? '';
  if (!/^\d{1,20}$/.test(lot) || BigInt(lot) < 1n || !/^\d{1,30}$/.test(amount) || BigInt(amount) < 1n || !isAddress(bidder)) {
    return reply({ ok: false, reason: 'Give lot, amount (points) and bidder.' }, 400);
  }
  const resource = `${url.origin}${url.pathname}?lot=${lot}&amount=${amount}&bidder=${bidder}`;
  const required = (error) => paymentRequired({ url: resource, auction, lot, amount, error });
  const reader = createPublicClient({ chain: sepolia, transport: http(rpc, { timeout: 30_000 }) });

  const payment = decodeHeader(request.headers.get(HEADERS.signature));
  if (!payment) {
    const lotState = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'getLot', args: [BigInt(lot)] }).catch(() => null);
    if (!lotState || lotState.seller === '0x0000000000000000000000000000000000000000') return reply({ ok: false, reason: 'That lot does not exist.' }, 404);
    if (lotState.closed || lotState.cancelled) return reply({ ok: false, reason: 'That lot is closed.' }, 409);
    const body = required('Payment required: send this bid onchain (0 Sepolia ETH, gas only), then retry with PAYMENT-SIGNATURE.');
    return reply(body, 402, { [HEADERS.required]: encodeHeader(body) });
  }

  const settlement = await verifyBidPayment({ reader, auction, lot, amount, bidder, payment });
  if (!settlement.success) {
    const body = required(`Payment rejected: ${settlement.errorReason}`);
    return reply(body, 402, { [HEADERS.required]: encodeHeader(body), [HEADERS.response]: encodeHeader(settlement) });
  }
  const after = await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'getLot', args: [BigInt(lot)] });
  return reply({ ok: true, lot, amount, bidder, high: after.high, leader: after.leader, transaction: settlement.transaction, paid: '0 Sepolia ETH (gas only)' }, 200, { [HEADERS.response]: encodeHeader(settlement) });
}
