// compile.mjs — compile contracts/PetChain.sol ด้วย solc-js (WASM) ไม่ต้องพึ่ง binary ภายนอก
// evmVersion 'paris' เพื่อไม่ emit PUSH0 ให้ local EVM รุ่นเก่าสับสน (ไม่กระทบ logic)
import solc from 'solc';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HARNESS_DIR = dirname(fileURLToPath(import.meta.url));
// node_modules ของ test/contracts (ที่ติดตั้ง @openzeppelin/contracts ไว้)
const NODE_MODULES = join(HARNESS_DIR, '..', 'node_modules');

let cached = null;

function findImport(path) {
  const candidates = [
    join(NODE_MODULES, path), // @openzeppelin/contracts/...
    join(NODE_MODULES, '@openzeppelin', 'contracts', path), // './Foo.sol', '../utils/Bar.sol'
  ];
  for (const c of candidates) {
    try {
      return { contents: readFileSync(c, 'utf8') };
    } catch {
      /* try next */
    }
  }
  return { error: `import not found: ${path}` };
}

export function compilePetChain() {
  if (cached) return cached;
  const solPath = join(HARNESS_DIR, '..', '..', '..', 'contracts', 'PetChain.sol');
  const input = {
    language: 'Solidity',
    sources: { 'contracts/PetChain.sol': { content: readFileSync(solPath, 'utf8') } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImport }));
  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`solc errors:\n${errors.map((e) => e.formattedMessage).join('\n')}`);
  }
  const c = output.contracts['contracts/PetChain.sol']['PetChain'];
  cached = {
    abi: c.abi,
    bytecode: `0x${c.evm.bytecode.object}`,
  };
  return cached;
}
