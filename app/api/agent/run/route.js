import { agentSetup, MAX_BUDGET, pickAccount, setBudget, STRATEGIES, tick } from '../../../../lib/agent-runner.mjs';
import { seatOf, seatsAddress, verifyOperator } from '../../../../lib/seats.mjs';
import { serial } from '../../../../lib/serial.mjs';
import { toJson } from '../../../../lib/json';

export const runtime = 'nodejs';
// A budget plus a bid is two Sepolia transactions, each waiting for its receipt.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const reply = (value, status = 200) => new Response(toJson(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, reason) => reply({ ok: false, reason }, status);

/** Whether this server can run the agent, and for which account. */
export async function GET() {
  const setup = agentSetup();
  if (!setup.ready) return reply({ ok: true, ready: false, reason: setup.reason });
  return reply({ ok: true, ready: true, account: setup.account, accounts: setup.accounts, ownerOnServer: Boolean(setup.ownerWallet) });
}

/**
 * Every POST carries auth (the operator's sign-in) and acts for the agent that operator claimed.
 * { action: 'budget', lot, cap, strategy }: set the budget (cap 0 stops the agent), then act once.
 * { action: 'tick', lot, strategy }: act once: bid over the high bid if outbid and the next bid fits the budget.
 */
export async function POST(request) {
  const setup = agentSetup();
  if (!setup.ready) return fail(503, setup.reason);
  let body;
  try { body = JSON.parse(await request.text()); } catch { return fail(400, 'The request body is not valid JSON.'); }
  const origin = new URL(request.url).origin;
  const lot = /^\d{1,20}$/.test(String(body.lot ?? '')) ? BigInt(body.lot) : 0n;
  const strategy = STRATEGIES.includes(body.strategy) ? body.strategy : 'steady';
  if (lot < 1n) return fail(400, 'Choose a lot.');
  // With seats configured, an operator controls only the agent they claimed, proven by their signed sign-in.
  let account;
  if (seatsAddress()) {
    let operator;
    try { operator = await verifyOperator(body.auth); } catch (error) { return fail(401, error.message); }
    account = await seatOf(setup.reader, operator);
    if (!account) return fail(403, 'Claim an agent first.');
  } else {
    try { account = pickAccount(setup, body.account); } catch (error) { return fail(400, error.message); }
  }
  try {
    if (body.action === 'budget') {
      const cap = /^\d{1,12}$/.test(String(body.cap ?? '')) ? BigInt(body.cap) : -1n;
      if (cap < 0n || cap > MAX_BUDGET) return fail(400, `The budget must be between 0 and ${MAX_BUDGET} points.`);
      const budget = await serial(() => setBudget(setup, lot, cap, account));
      const step = cap === 0n ? null : await serial(() => tick(setup, lot, strategy, { origin, account }));
      return reply({ ok: true, budget, step });
    }
    if (body.action === 'tick') return reply({ ok: true, step: await serial(() => tick(setup, lot, strategy, { origin, account })) });
    return fail(400, 'Unknown action.');
  } catch (error) {
    return fail(502, error.shortMessage ?? error.message ?? 'The agent failed.');
  }
}
