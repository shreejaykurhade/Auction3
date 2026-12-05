import { readFileSync } from 'node:fs';
import path from 'node:path';
import solc from 'solc';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

export function GET() {
  const source = readFileSync(path.resolve('contracts/FounderPass.sol'), 'utf8');
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity', sources: { 'FounderPass.sol': { content: source } },
    settings: { evmVersion: 'cancun', optimizer: { enabled: true }, outputSelection: { '*': { '*': ['evm.bytecode.object'] } } },
  }), { import: (file) => {
    if (!file.startsWith('@openzeppelin/contracts/') || file.includes('..')) return { error: 'Unsupported import' };
    try { return { contents: readFileSync(path.resolve('node_modules', file), 'utf8') }; }
    catch { return { error: `Missing dependency: ${file}` }; }
  } }));
  const bytecode = output.contracts?.['FounderPass.sol']?.FounderPass?.evm.bytecode.object;
  if (!bytecode) throw new Error(output.errors?.map((error) => error.formattedMessage).join('\n') ?? 'Founder Pass compilation failed');
  return Response.json({ bytecode: `0x${bytecode}` });
}
