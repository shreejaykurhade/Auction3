import { GUARD_CONTROLLER_FUNCTION_SELECTORS as G, GuardController } from '@bloxchain/sdk';
import { ALL_ERROR_ABI } from '@bloxchain/sdk/abi';
import { createPublicClient, createWalletClient, http, isAddress, recoverTypedDataAddress, toFunctionSelector } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { auctionAbi } from '../../../../lib/auction';
import { governedAccount } from '../../../../lib/governance';
import { attachSignature, describeOutcome, prepareGoverned, submitGoverned, typedDataFor } from '../../../../lib/governed';
import { fromJson, toJson } from '../../../../lib/json';

export const runtime = 'nodejs';
// Submitting waits for the Sepolia receipt (one or two blocks), which can outlast the default function timeout.
export const maxDuration = 60;

// The owner signs a mandate in their browser wallet; this relay is the account's broadcaster. It only ever submits
// an owner-signed setMandate for this account on this Auction3, and it checks the signature before spending gas.
// The broadcaster key holds gas money only: it cannot sign requests, and any change it made would break the signature.
const MANDATE_GAS = BigInt(process.env.MANDATE_INNER_GAS ?? 1_500_000);
const mandateSelector = toFunctionSelector('setMandate(uint256,uint128,uint64)');
const MAX_POINTS = (1n << 128n) - 1n;
const same = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const fail = (status, reason) => Response.json({ ok: false, reason }, { status });
const reply = (value) => new Response(toJson({ ok: true, ...value }), { headers: { 'content-type': 'application/json' } });

export async function POST(request) {
  const auction = process.env.NEXT_PUBLIC_AUCTION_ADDRESS?.trim();
  const rpc = process.env.SEPOLIA_RPC_URL?.trim() || process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
  const broadcasterKey = process.env.BROADCASTER_PRIVATE_KEY?.trim();
  if (!auction || !isAddress(auction) || !rpc || !broadcasterKey) return fail(503, 'The mandate relay is not configured on this server. Use the command-line steps instead.');
  const reader = createPublicClient({ chain: sepolia, transport: http(rpc, { timeout: 60_000 }) });
  const base = { reader, chain: sepolia, account: governedAccount };
  let body;
  try { body = fromJson(await request.text()); } catch { return fail(400, 'The request body is not valid JSON.'); }

  try {
    const owner = await new GuardController(reader, undefined, governedAccount, sepolia).owner();

    if (body.step === 'prepare') {
      const lot = /^\d{1,20}$/.test(String(body.lot ?? '')) ? BigInt(body.lot) : 0n;
      const cap = /^\d{1,39}$/.test(String(body.cap ?? '')) ? BigInt(body.cap) : -1n;
      const hours = Number(body.hours);
      if (lot < 1n || lot > await reader.readContract({ address: auction, abi: auctionAbi, functionName: 'count' })) return fail(400, 'That lot does not exist.');
      if (cap < 0n || cap > MAX_POINTS) return fail(400, 'The cap is out of range.');
      if (!Number.isInteger(hours) || hours < 1 || hours > 720) return fail(400, 'Choose between 1 and 720 hours.');
      const expiry = (await reader.getBlock()).timestamp + BigInt(hours) * 3600n;
      const unsigned = await prepareGoverned({ ...base, signer: owner, target: auction, abi: auctionAbi, functionName: 'setMandate', args: [lot, cap, expiry], operationName: 'AUCTION3_MANDATE', gas: MANDATE_GAS, ttl: 600n });
      return reply({ owner, expiry, unsigned, typedData: await typedDataFor({ ...base, unsigned }) });
    }

    if (body.step === 'submit') {
      const { unsigned, signature } = body;
      const params = unsigned?.txRecord?.params;
      if (!params || typeof signature !== 'string') return fail(400, 'Missing the signed mandate.');
      if (!same(params.target, auction) || params.executionSelector !== mandateSelector || !same(params.requester, owner)) return fail(400, 'This relay only submits the owner’s setMandate on this auction.');
      if (!same(unsigned.params?.handlerContract, governedAccount) || unsigned.params?.handlerSelector !== G.REQUEST_AND_APPROVE_EXECUTION_SELECTOR) return fail(400, 'Unexpected handler for this account.');
      const typedData = await typedDataFor({ ...base, unsigned });
      const signer = await recoverTypedDataAddress({ ...typedData, signature }).catch(() => null);
      if (!same(signer, owner)) return fail(403, `This must be signed by the account owner (${owner}).`);
      const signed = await attachSignature({ ...base, unsigned, signature });
      const broadcasterWallet = createWalletClient({ chain: sepolia, transport: http(rpc, { timeout: 60_000 }), account: privateKeyToAccount(broadcasterKey) });
      const result = await submitGoverned({ ...base, broadcasterWallet, signed, gas: MANDATE_GAS, abi: [...auctionAbi, ...ALL_ERROR_ABI] });
      if (!result.completed) return fail(502, `The account did not complete the mandate: ${describeOutcome(result)}`);
      return reply({ hash: result.hash, txId: result.outcomes[0]?.txId ?? null });
    }

    return fail(400, 'Unknown step.');
  } catch (error) {
    return fail(502, error.shortMessage ?? error.message ?? 'The relay failed.');
  }
}
