import { compileContracts } from '../../../lib/compile.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

export async function GET() {
  try {
    const bytecode = compileContracts(['Auction3'])['Auction3.sol'].Auction3.evm.bytecode.object;
    return Response.json({ bytecode: `0x${bytecode}` });
  } catch {
    return new Response('Compilation failed', { status: 500 });
  }
}
