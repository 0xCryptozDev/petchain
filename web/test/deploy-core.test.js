import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AbiCoder, getCreateAddress } from 'ethers';
import {
  DEPLOY_STATES,
  DEPLOY_TRANSITIONS,
  MIN_DEPLOY_WEI,
  REQUIRED_ABI_ENTRIES,
  buildDeployData,
  canDeployTransition,
  checkBalance,
  estimateRequiredWei,
  resolveContractAddress,
  validateArtifact,
  validateCommittee,
} from '../src/features/deploy/deploy-core.js';

// อ่าน artifact.json จริงที่ commit มา (DeployPage import ผ่าน Vite — ฝั่ง test อ่านด้วย fs
// เพื่อให้ node --test ไม่ต้องพึ่ง import attribute ของ JSON)
const realArtifact = JSON.parse(
  readFileSync(fileURLToPath(new URL('../src/features/deploy/artifact.json', import.meta.url)), 'utf8'),
);

const A = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'; // checksummed test address
const B = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const C = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';

/** artifact จำลองเล็ก ๆ สำหรับทดสอบ encode (bytecode สั้นแต่ hex ถูกต้อง) */
const tinyArtifact = {
  contract: 'Tiny',
  abi: [
    {
      type: 'constructor',
      inputs: [{ internalType: 'address[3]', name: '_committee', type: 'address[3]' }],
    },
    { type: 'function', name: 'registerPet', inputs: [], outputs: [] },
    { type: 'function', name: 'getPet', inputs: [], outputs: [] },
    { type: 'function', name: 'getCommittee', inputs: [], outputs: [] },
    { type: 'function', name: 'petCount', inputs: [], outputs: [] },
  ],
  bytecode: '0x6080604052',
};

// ---------- validateArtifact ----------

test('validateArtifact ผ่านกับ artifact.json จริงที่ commit มา (deterministic จาก build-artifact.mjs)', () => {
  const result = validateArtifact(realArtifact);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.bytecodeBytes, 15043);
  assert.deepEqual(
    result.constructorInputs.map((i) => i.type),
    ['address[3]'],
  );
});

test('validateArtifact จับ bytecode ไม่ใช่ hex / เลขคี่ / ว่าง', () => {
  assert.ok(validateArtifact({ ...tinyArtifact, bytecode: 'zz88' }).errors.some((e) => /hex/.test(e)));
  assert.ok(validateArtifact({ ...tinyArtifact, bytecode: '0x123' }).errors.some((e) => /คี่/.test(e)));
  assert.ok(validateArtifact({ ...tinyArtifact, bytecode: '0x' }).errors.some((e) => /ว่าง/.test(e)));
});

test('validateArtifact จับ abi ไม่ใช่ array / ไม่มี constructor / constructor type ผิด / ขาด entry จำเป็น', () => {
  assert.ok(validateArtifact(null).errors.length > 0);
  assert.ok(validateArtifact({ bytecode: '0x60', abi: [] }).errors.length > 0);

  const noCtor = { ...tinyArtifact, abi: tinyArtifact.abi.filter((e) => e.type !== 'constructor') };
  assert.ok(validateArtifact(noCtor).errors.some((e) => /constructor/.test(e)));

  const wrongCtor = {
    ...tinyArtifact,
    abi: [
      { type: 'constructor', inputs: [] },
      ...tinyArtifact.abi.filter((e) => e.type !== 'constructor'),
    ],
  };
  assert.ok(validateArtifact(wrongCtor).errors.some((e) => /address\[3\]/.test(e)));

  const missingEntry = {
    ...tinyArtifact,
    abi: tinyArtifact.abi.filter((e) => !REQUIRED_ABI_ENTRIES.includes(e.name)),
  };
  assert.equal(validateArtifact(missingEntry).errors.length, REQUIRED_ABI_ENTRIES.length);
});

test('REQUIRED_ABI_ENTRIES ครอบฟังก์ชันที่ระบบใช้จริง', () => {
  assert.ok(REQUIRED_ABI_ENTRIES.includes('registerPet'));
  assert.ok(REQUIRED_ABI_ENTRIES.includes('getPet'));
  assert.ok(REQUIRED_ABI_ENTRIES.includes('getCommittee'));
  assert.ok(REQUIRED_ABI_ENTRIES.includes('petCount'));
});

// ---------- validateCommittee ----------

test('validateCommittee ผ่าน 3 ที่อยู่ถูกต้อง และ checksum ให้เสมอ', () => {
  const upperHex = `0x${C.slice(2).toUpperCase()}`; // ตัวพิมพ์ใหญ่ทั้งหมด (คง 0x นำหน้า)
  const result = validateCommittee([A.toLowerCase(), B, upperHex]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.deepEqual(result.checksummed, [A, B, C]); // lowercase/uppercase เข้า → checksummed ออก
});

test('validateCommittee ปฏิเสธจำนวนไม่ครบ / format ผิด / ศูนย์ / ซ้ำ', () => {
  const short = validateCommittee([A, B]);
  assert.ok(short.errors.some((e) => /ครบ 3/.test(e)));
  assert.equal(short.ok, false);

  const badFormat = validateCommittee([A, B, 'not-an-address']);
  assert.ok(badFormat.errors.some((e) => /คนที่ 3/.test(e)));

  const zero = validateCommittee([A, B, '0x0000000000000000000000000000000000000000']);
  assert.ok(zero.errors.some((e) => /ศูนย์/.test(e)));

  const dup = validateCommittee([A, A, B]);
  assert.ok(dup.errors.some((e) => /ซ้ำ/.test(e)));
  assert.equal(dup.ok, false);
});

// ---------- buildDeployData (encodeDeploy ต่อท้าย bytecode) ----------

/** decode constructor args จาก tail ของ deploy data — ตรวจว่า args ต่อท้ายถูกต้องตาม type */
function decodeCommitteeTail(data, bytecodeBytes) {
  const tail = `0x${data.slice(2 + bytecodeBytes * 2)}`;
  return new AbiCoder().decode(['address[3]'], tail);
}

test('buildDeployData = bytecode + encoded constructor args และ decode กลับได้ตรง', () => {
  const data = buildDeployData(tinyArtifact, [A, B, C]);
  assert.ok(data.startsWith(tinyArtifact.bytecode));
  assert.ok(data.length > tinyArtifact.bytecode.length);
  // ตัว bytecode ไม่ถูกแก้ — เทียบ prefix แบบ case-sensitive
  assert.equal(data.slice(0, tinyArtifact.bytecode.length), tinyArtifact.bytecode);
  // tail = encoded args — ต้อง decode กลับได้ address เดิม (AbiCoder strict: tail ยาวเกิน/ขาด = throw)
  const bytecodeBytes = (tinyArtifact.bytecode.length - 2) / 2;
  // address[3] decode กลับมาเป็น tuple เดียว — ค่าที่อยู่ด้านใน checksummed ตาม EIP-55
  assert.deepEqual([...decodeCommitteeTail(data, bytecodeBytes)[0]], [A, B, C]);
});

test('buildDeployData deterministic — เรียกซ้ำได้ผลเดิม', () => {
  assert.equal(buildDeployData(tinyArtifact, [A, B, C]), buildDeployData(tinyArtifact, [A, B, C]));
});

test('buildDeployData ทำงานกับ artifact จริง (PetChain) — args ต่อท้าย 15043 bytes', () => {
  const data = buildDeployData(realArtifact, [A, B, C]);
  const dataBytes = (data.length - 2) / 2;
  assert.ok(data.startsWith(realArtifact.bytecode));
  assert.ok(dataBytes > 15043); // bytecode 15043 bytes + encoded committee ต่อท้าย
  // tail หลัง bytecode ต้องเป็น encoded address[3] (96 bytes) ที่ decode กลับตรงพอดี
  const tailBytes = dataBytes - 15043;
  assert.equal(tailBytes, 96); // 3 addresses × 32 bytes
  assert.deepEqual([...decodeCommitteeTail(data, 15043)[0]], [A, B, C]);
});

test('buildDeployData throw พร้อมเหตุผลเมื่อ artifact หรือกรรมการไม่ผ่าน', () => {
  assert.throws(() => buildDeployData(null, [A, B, C]), /artifact/);
  assert.throws(() => buildDeployData(tinyArtifact, [A, A, B]), /ซ้ำ/);
  assert.throws(() => buildDeployData(tinyArtifact, [A, B]), /ครบ 3/);
});

// ---------- resolveContractAddress ----------

test('resolveContractAddress ใช้ receipt.contractAddress ก่อนถ้ามีจริง', () => {
  const address = resolveContractAddress({ status: 1, contractAddress: A, from: B, nonce: 0 });
  assert.equal(address, A);
});

test('resolveContractAddress fallback คำนวณ CREATE จาก from + nonce', () => {
  const expected = getCreateAddress({ from: B, nonce: 7 });
  const address = resolveContractAddress({ status: 1, from: B, nonce: 7 });
  assert.equal(address, expected);
  // nonce ต่าง 1 → address ต่างกัน (ยืนยันว่า nonce ถูกใช้จริง ไม่ใช่ค่าคงที่)
  assert.notEqual(address, getCreateAddress({ from: B, nonce: 8 }));
});

test('resolveContractAddress ปฏิเสธทุกกรณีที่ไม่มี receipt หรือธุรกรรมล้มเหลว — ห้ามเดา address', () => {
  assert.throws(() => resolveContractAddress(null), /receipt/);
  assert.throws(() => resolveContractAddress(undefined), /receipt/);
  assert.throws(() => resolveContractAddress({ status: 0, from: B, nonce: 0 }), /ล้มเหลว/);
  assert.throws(() => resolveContractAddress({ status: 1 }), /from\/nonce/);
});

// ---------- state machine ----------

test('state machine: ทุก state อยู่ในตาราง transition ครบ', () => {
  for (const state of DEPLOY_STATES)
    assert.ok(Array.isArray(DEPLOY_TRANSITIONS[state]), `ขาด transition ของ ${state}`);
  assert.ok(DEPLOY_STATES.includes('validate-committee')); // ตาม correction — ตรวจกรรมการก่อนเปิด Wallet
});

test('state machine: ทางเดินหลัก idle → connecting → ready → validate-committee → waiting-sign → pending → confirmed', () => {
  const path = ['idle', 'connecting', 'ready', 'validate-committee', 'waiting-sign', 'pending', 'confirmed'];
  for (let i = 0; i < path.length - 1; i++)
    assert.equal(canDeployTransition(path[i], path[i + 1]), true, `${path[i]} → ${path[i + 1]}`);
});

test('state machine: ทางกลับ/ทาง error ถูกอนุญาตที่ถูกต้องเท่านั้น', () => {
  assert.equal(canDeployTransition('connecting', 'failed'), true);
  assert.equal(canDeployTransition('waiting-sign', 'failed'), true);
  assert.equal(canDeployTransition('waiting-sign', 'ready'), true); // reject แล้วลองใหม่
  assert.equal(canDeployTransition('pending', 'failed'), true);
  assert.equal(canDeployTransition('failed', 'ready'), true);
  assert.equal(canDeployTransition('confirmed', 'ready'), true); // deploy ใหม่ = สร้าง contract ที่สอง
  assert.equal(canDeployTransition('confirmed', 'idle'), true);

  // ห้ามข้ามทาง
  assert.equal(canDeployTransition('idle', 'waiting-sign'), false);
  assert.equal(canDeployTransition('idle', 'pending'), false);
  assert.equal(canDeployTransition('ready', 'pending'), false);
  assert.equal(canDeployTransition('pending', 'ready'), false);
  assert.equal(canDeployTransition('validate-committee', 'confirmed'), false);
});

test('state machine: set state เดิมซ้ำไม่ถือว่าข้ามทาง และ state ไม่รู้จักเป็น false', () => {
  assert.equal(canDeployTransition('ready', 'ready'), true);
  assert.equal(canDeployTransition('bogus', 'ready'), false);
  assert.equal(canDeployTransition('ready', 'bogus'), false);
});

// ---------- checkBalance ----------

test('checkBalance ผ่านเมื่อ ≥ เกณฑ์ (default = floor 0.05 ETH) และแสดงยอดจริง', () => {
  const at = checkBalance(MIN_DEPLOY_WEI);
  assert.equal(at.ok, true);
  assert.equal(at.label, '0.05 ETH');
  const above = checkBalance(1123456789000000000n); // 1.123456789 ETH
  assert.equal(above.ok, true);
  assert.equal(above.label, '1.123456789 ETH');
});

test('checkBalance รับเกณฑ์จากประมาณการ gas จริง (requiredWei) — ต่ำกว่าประมาณการไม่ผ่าน', () => {
  // ยอด 0.06 ETH ผ่าน floor 0.05 แต่ไม่ผ่านประมาณการ 0.068 ETH
  const required = 68000000000000000n;
  assert.equal(checkBalance(60000000000000000n).ok, true);
  assert.equal(checkBalance(60000000000000000n, required).ok, false);
  assert.equal(checkBalance(70000000000000000n, required).ok, true);
});

// ---------- estimateRequiredWei (cryptoz-review: เกณฑ์ gas จาก RPC จริง) ----------

test('estimateRequiredWei = gas × maxFee × buffer ปัดขึ้น (gas จริง 22,823,974 units)', () => {
  // 22,823,974 gas × 2 gwei = 0.045647948 ETH → +20% = 0.0547775376 ETH
  assert.equal(estimateRequiredWei(22823974n, 2000000000n), 54777537600000000n);
  // 30 gwei (spike): 22,823,974 × 30 gwei = 0.6847 ETH → +20% = 0.821663064 ETH
  assert.equal(estimateRequiredWei(22823974n, 30000000000n), 821663064000000000n);
});

test('estimateRequiredWei ปัดขึ้นเป็น wei และระบุ buffer เองได้', () => {
  assert.equal(estimateRequiredWei(1n, 1n, 100n), 1n);
  assert.equal(estimateRequiredWei(1n, 3n, 200n), 6n); // 6 wei เป๊ะ
  assert.equal(estimateRequiredWei(1n, 1n, 333n), 4n); // 3.33 → ปัดขึ้น 4
});

test('estimateRequiredWei คืน null เมื่อ input ใช้ไม่ได้ — ไม่ throw ให้ UI ล้ม', () => {
  assert.equal(estimateRequiredWei('abc', 1n), null);
  assert.equal(estimateRequiredWei(0n, 1n), null);
  assert.equal(estimateRequiredWei(1n, -5n), null);
  assert.equal(estimateRequiredWei(undefined, undefined), null);
  assert.equal(estimateRequiredWei(22823974n, 2000000000n, 0n), null);
});

test('MIN_DEPLOY_ETH คือ 0.05 (ยกจาก 0.001 ตาม cryptoz-review — gas 22.8M units)', () => {
  assert.equal(MIN_DEPLOY_WEI, 50000000000000000n);
});

test('checkBalance ไม่ผ่านเมื่อต่ำกว่าเกณฑ์ และค่าใช้ไม่ได้ไม่ throw', () => {
  assert.equal(checkBalance(MIN_DEPLOY_WEI - 1n).ok, false);
  assert.equal(checkBalance(0n).ok, false);
  assert.equal(checkBalance('abc').label, '—');
  assert.equal(checkBalance('abc').ok, false);
});

// ---------- artifact.json จริงตรงกับ source (กัน commit ข้าม build) ----------

test('artifact.json ที่ commit มี sourceSha256 ตรงกับ contracts/PetChain.sol ปัจจุบัน', () => {
  const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
  const source = readFileSync(`${repoRoot}contracts/PetChain.sol`);
  assert.equal(
    realArtifact.sourceSha256,
    createHash('sha256').update(source).digest('hex'),
    'artifact.json ไม่ตรงกับ source — รัน node scripts/build-artifact.mjs ใหม่',
  );
});
