#!/usr/bin/env node
/**
 * build-artifact.mjs — compile contracts/PetChain.sol ด้วย solc-js แล้วเขียน artifact
 * สำหรับหน้า /deploy (web/src/features/deploy/artifact.json)
 *
 * หลักการ (ขอบเขตงาน deploy-ui):
 * - compile บนเครื่องล่วงหน้าเท่านั้น — ห้าม compile ใน browser
 * - reuse `compilePetChain()` จาก test/contracts/harness/compile.mjs เป็นตัว compile เดียวของ repo
 *   (optimizer runs=200, evmVersion paris ตาม harness — artifact ต้อง deterministic จาก source)
 * - ไม่ใส่ timestamp ใน artifact เพื่อให้รันซ้ำได้ผล byte-identical
 *
 * รันจาก root ของ repo: node scripts/build-artifact.mjs
 * (ต้อง `npm ci` ที่ test/contracts/ ก่อน เพราะใช้ solc + @openzeppelin/contracts ของ harness)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compilePetChain } from '../test/contracts/harness/compile.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url)); // scripts/
const REPO = join(ROOT, '..');
const SOL_PATH = join(REPO, 'contracts', 'PetChain.sol');
const OUT_PATH = join(REPO, 'web', 'src', 'features', 'deploy', 'artifact.json');

const { abi, bytecode } = compilePetChain();

if (!/^0x[0-9a-fA-F]+$/.test(bytecode) || bytecode.length <= 2)
  throw new Error('bytecode ที่ได้จาก compile ไม่ใช่ hex ที่ใช้ได้');
if (!Array.isArray(abi) || abi.length === 0) throw new Error('ABI ที่ได้จาก compile ว่างเปล่า');

const sourceHash = createHash('sha256').update(readFileSync(SOL_PATH)).digest('hex');

const artifact = {
  contract: 'PetChain',
  source: relative(REPO, SOL_PATH).split(sep).join('/'),
  sourceSha256: sourceHash,
  compiler: 'solc-js 0.8.28 (optimizer runs=200, evmVersion paris — settings เดียวกับ test/contracts/harness)',
  constructorNote:
    'constructor รับ address[3] _committee — หน้า /deploy ต้อง encode args ต่อท้าย bytecode ก่อน eth_sendTransaction',
  abi,
  bytecode,
};

mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');

const constructorAbi = abi.find((entry) => entry.type === 'constructor');
console.log(` artifact.json เขียนแล้ว: ${relative(REPO, OUT_PATH).split(sep).join('/')}`);
console.log(`   bytecode: ${bytecode.length} ตัวอักษร (${(bytecode.length - 2) / 2} bytes)`);
console.log(`   abi entries: ${abi.length}, constructor inputs: ${JSON.stringify(constructorAbi?.inputs)}`);
