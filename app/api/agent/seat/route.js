import { agentSetup } from '../../../../lib/agent-runner.mjs';
import { readSeats, seatOf, seatsAbi, seatsAddress, verifyOperator } from '../../../../lib/seats.mjs';
import { serial } from '../../../../lib/serial.mjs';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const reply = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } });

/** Every agent and the operator holding it. */
export async function GET() {
  const setup = agentSetup();
  if (!setup.ready || !seatsAddress()) return reply({ ok: false, reason: setup.reason ?? 'Agent seats are not configured.' }, 503);
  return reply({ ok: true, contract: seatsAddress(), seats: await readSeats(setup.reader) });
}

/**
 * { action: 'claim' | 'release', auth: { account, signedAt, signature } }
 * claim: seat the signed-in operator at the first free agent (first come, first served). release: free their agent.
 * Recorded onchain by AgentSeats; the site's relay pays the gas.
 */
export async function POST(request) {
  const setup = agentSetup();
  if (!setup.ready || !seatsAddress()) return reply({ ok: false, reason: setup.reason ?? 'Agent seats are not configured.' }, 503);
  let body;
  try { body = await request.json(); } catch { return reply({ ok: false, reason: 'The request body is not valid JSON.' }, 400); }
  let operator;
  try { operator = await verifyOperator(body.auth); } catch (error) { return reply({ ok: false, reason: error.message }, 401); }
  if (!['claim', 'release'].includes(body.action)) return reply({ ok: false, reason: 'Unknown action.' }, 400);
  try {
    const current = await seatOf(setup.reader, operator);
    if (body.action === 'claim' && current) return reply({ ok: true, agent: current, seats: await readSeats(setup.reader) });
    if (body.action === 'release' && !current) return reply({ ok: true, agent: null, seats: await readSeats(setup.reader) });
    const hash = await serial(async () => {
      const { request: tx } = await setup.reader.simulateContract({ account: setup.broadcasterWallet.account, address: seatsAddress(), abi: seatsAbi, functionName: body.action, args: [operator] });
      const sent = await setup.broadcasterWallet.writeContract(tx);
      const receipt = await setup.reader.waitForTransactionReceipt({ hash: sent, timeout: 50_000 });
      if (receipt.status !== 'success') throw new Error('The seat transaction reverted.');
      return sent;
    });
    // The public RPC can lag a block behind the receipt: read the seat until it shows the change.
    let agent = current;
    for (let attempt = 0; attempt < 6; attempt++) {
      agent = await seatOf(setup.reader, operator);
      if (body.action === 'claim' ? agent : !agent) break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    return reply({ ok: true, hash, agent, seats: await readSeats(setup.reader) });
  } catch (error) {
    const reason = /NoFreeAgent/.test(`${error.message}${error.shortMessage}`) ? 'Every agent is taken. Ask an operator to release theirs.' : error.shortMessage ?? error.message;
    return reply({ ok: false, reason }, 409);
  }
}
