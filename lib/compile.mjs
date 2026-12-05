import { readFileSync } from 'node:fs';
import path from 'node:path';
import solc from 'solc';

const root = process.cwd();

function findImports(importPath) {
  for (const base of [path.join(root, 'contracts'), path.join(root, 'node_modules')]) {
    try { return { contents: readFileSync(path.join(base, importPath), 'utf8') }; } catch {}
  }
  return { error: `Import not found: ${importPath}` };
}

/** Compile contracts/<name>.sol (plus optional extra sources) and return the requested contracts. */
export function compileContracts(names, { evmVersion = 'cancun', extra = {} } = {}) {
  const sources = Object.fromEntries(names.map((name) => [`${name}.sol`, { content: readFileSync(path.join(root, 'contracts', `${name}.sol`), 'utf8') }]));
  for (const [file, content] of Object.entries(extra)) sources[file] = { content };
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources,
    settings: { evmVersion, optimizer: { enabled: true }, viaIR: true, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  }), { import: findImports }));
  const errors = (output.errors ?? []).filter((error) => error.severity === 'error');
  if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
  return output.contracts;
}
