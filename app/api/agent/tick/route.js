import { agentSetup, lotsWithBudget, tick } from '../../../../lib/agent-runner.mjs';
import { serial } from '../../../../lib/serial.mjs';
import { toJson } from '../../../../lib/json';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

// The agent's heartbeat: for every open lot with a live budget, bid over the high bid if the account was outbid.
// Safe to call from anywhere: it can only ever bid within the budget the owner set onchain.
async function run(request) {
  const origin = new URL(request.url).origin;
  const setup = agentSetup();
  if (!setup.ready) return new Response(toJson({ ok: false, reason: setup.reason }), { status: 503, headers: { 'content-type': 'application/json' } });
  const steps = [];
  for (const { id, account } of await lotsWithBudget(setup)) {
    try { steps.push(await serial(() => tick(setup, id, 'steady', { origin, account }))); } catch (error) { steps.push({ lot: id, account, acted: false, error: error.shortMessage ?? error.message }); }
  }
  return new Response(toJson({ ok: true, steps }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

export const GET = run;
export const POST = run;
