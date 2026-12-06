import { governedAccount } from '../../../../lib/governance.js';
import { registrationCard } from '../../../../lib/erc8004.mjs';

export const dynamic = 'force-dynamic';

/** The buyer agent's ERC-8004 registration card: the agentURI its identity token points at. */
export function GET(request) {
  const card = registrationCard({ origin: new URL(request.url).origin, account: governedAccount, auction: process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim() });
  return Response.json(card, { headers: { 'cache-control': 'public, max-age=60', 'access-control-allow-origin': '*' } });
}
