import { governedAccount } from '../../../../lib/governance';
import { readGovernanceReport } from '../../../../lib/governance-report.mjs';

export const runtime = 'nodejs';
// Dozens of RPC reads against a public Sepolia node; give it room beyond the default function timeout.
export const maxDuration = 60;

// The governance report for the agent's Bloxchain account: roles, permissions, whitelists, flow readiness,
// the account's transaction history and its mandates. Public data, read live from Sepolia.
let cache = { key: '', at: 0, body: '' };
const TTL_MS = 8000;

export async function GET() {
  const auction = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim() || undefined;
  const formats = process.env.NEXT_PUBLIC_FORMATS_ADDRESS?.trim() || undefined;
  const rpc = process.env.SEPOLIA_RPC_URL?.trim() || process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() || 'https://ethereum-sepolia-rpc.publicnode.com';
  const key = `${governedAccount}:${auction}:${formats}`;
  if (cache.key === key && Date.now() - cache.at < TTL_MS) return new Response(cache.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  try {
    const report = await readGovernanceReport({ account: governedAccount, auction, formats, rpc });
    const body = JSON.stringify(report, (_, value) => (typeof value === 'bigint' ? value.toString() : value));
    cache = { key, at: Date.now(), body };
    return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  } catch (error) {
    return Response.json({ ok: false, account: governedAccount, reason: error.shortMessage ?? error.message ?? 'Could not read the account.' }, { status: 502 });
  }
}
