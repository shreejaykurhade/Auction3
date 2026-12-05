import { readFile } from 'node:fs/promises';
import path from 'node:path';
import solc from 'solc';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

export async function GET() {
  const content = await readFile(path.join(process.cwd(), 'contracts', 'Auction3.sol'), 'utf8');
  const result = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'Auction3.sol': { content } },
    settings: {
      evmVersion: 'cancun', optimizer: { enabled: true }, viaIR: true,
      outputSelection: { '*': { '*': ['evm.bytecode.object'] } },
    },
  })));
  const bytecode = result.contracts?.['Auction3.sol']?.Auction3?.evm.bytecode.object;
  return bytecode ? Response.json({ bytecode: `0x${bytecode}` }) : new Response('Compilation failed', { status: 500 });
}
