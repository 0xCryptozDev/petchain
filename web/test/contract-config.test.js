import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getAddress } from 'ethers';
import {
  CONTRACT_ADDRESS_STORAGE_KEY,
  __setEnvAddressForTests,
  clearContractAddress,
  getContractAddress,
  setContractAddress,
  subscribe,
  validateContractAddress,
} from '../src/features/shared/contract-config.js';

// --- localStorage จำลอง (node --test ไม่มี localStorage จริง) ---
class MockStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

// 0x5aaeb… มาจากตารางทดสอบ checksum ของ EIP-55 (เขียนตัวเล็ก — ต้องถูกแปลงเป็น checksummed)
const LOWERCASE = '0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed';
const CHECKSUMMED = getAddress(LOWERCASE);
// ตัวอักษรพิมพ์ใหญ่-เล็กไม่ตรง checksum — พลิกตัวอักษร a-f ตัวแรกของ CHECKSUMMED (ไม่ใช่ตัวเลข 0-9)
const firstLetterIndex = CHECKSUMMED.slice(2).search(/[a-fA-F]/) + 2;
const BAD_CHECKSUM =
  CHECKSUMMED.slice(0, firstLetterIndex) +
  (CHECKSUMMED[firstLetterIndex] === CHECKSUMMED[firstLetterIndex].toLowerCase()
    ? CHECKSUMMED[firstLetterIndex].toUpperCase()
    : CHECKSUMMED[firstLetterIndex].toLowerCase()) +
  CHECKSUMMED.slice(firstLetterIndex + 1);

beforeEach(() => {
  globalThis.localStorage = new MockStorage();
  __setEnvAddressForTests(null);
});

test('validateContractAddress ปฏิเสธค่าว่างพร้อมข้อความบอกให้วาง address', () => {
  for (const value of ['', '   ', null, undefined]) {
    const check = validateContractAddress(value);
    assert.equal(check.ok, false);
    assert.match(check.message, /วาง Contract Address/);
  }
});

test('validateContractAddress ปฏิเสธรูปแบบผิด (สั้นเกิน/ไม่มี 0x/ตัวอักษรนอก hex)', () => {
  for (const value of ['0x123', 'abc', '0x' + 'ab'.repeat(20) + 'zz', LOWERCASE.slice(0, 41)]) {
    const check = validateContractAddress(value);
    assert.equal(check.ok, false);
    assert.match(check.message, /รูปแบบที่อยู่ไม่ถูกต้อง/);
  }
});

test('validateContractAddress ปฏิเสธ zero address', () => {
  const check = validateContractAddress('0x' + '0'.repeat(40));
  assert.equal(check.ok, false);
  assert.match(check.message, /zero address/);
});

test('validateContractAddress ปฏิเสธตัวอักษรไม่ตรง checksum (EIP-55)', () => {
  const check = validateContractAddress(BAD_CHECKSUM);
  assert.equal(check.ok, false);
  assert.match(check.message, /checksum/i);
});

test('validateContractAddress ผ่านทั้งตัวเล็กและ checksummed โดยแปลงเป็น checksummed เสมอ', () => {
  assert.deepEqual(validateContractAddress(LOWERCASE), { ok: true, address: CHECKSUMMED });
  assert.deepEqual(validateContractAddress(CHECKSUMMED), { ok: true, address: CHECKSUMMED });
  assert.deepEqual(validateContractAddress(`  ${LOWERCASE}  `), { ok: true, address: CHECKSUMMED });
});

test('getContractAddress คืน source none เมื่อไม่มีทั้ง storage และ env', () => {
  assert.deepEqual(getContractAddress(), { address: null, source: 'none' });
});

test('getContractAddress คืน source env เมื่อมีแต่ค่า env (และแปลงเป็น checksummed)', () => {
  __setEnvAddressForTests(LOWERCASE);
  assert.deepEqual(getContractAddress(), { address: CHECKSUMMED, source: 'env' });
  __setEnvAddressForTests('0x123'); // env เสียก็ไม่ใช้ — กลับไป none
  assert.deepEqual(getContractAddress(), { address: null, source: 'none' });
});

test('ค่าที่ผู้ใช้ตั้ง (user) มาก่อนค่า env เสมอ', () => {
  __setEnvAddressForTests(CHECKSUMMED);
  setContractAddress(LOWERCASE);
  assert.deepEqual(getContractAddress(), { address: CHECKSUMMED, source: 'user' });
});

test('setContractAddress เก็บเป็น checksummed ใน localStorage ตาม key ที่กำหนด', () => {
  setContractAddress(LOWERCASE);
  assert.equal(globalThis.localStorage.getItem(CONTRACT_ADDRESS_STORAGE_KEY), CHECKSUMMED);
  assert.deepEqual(getContractAddress(), { address: CHECKSUMMED, source: 'user' });
});

test('setContractAddress โยน Error ข้อความไทยเมื่อค่าไม่ผ่าน และไม่แตะ storage', () => {
  for (const value of ['0x123', '0x' + '0'.repeat(40), BAD_CHECKSUM, '']) {
    assert.throws(() => setContractAddress(value), /0x|กรุณา|ที่อยู่|zero|checksum/i);
  }
  assert.equal(globalThis.localStorage.getItem(CONTRACT_ADDRESS_STORAGE_KEY), null);
});

test('ค่าใน storage ที่เสียไม่ทำให้ระบบพัง — ข้ามไป fallback ตามลำดับความสำคัญ', () => {
  globalThis.localStorage.setItem(CONTRACT_ADDRESS_STORAGE_KEY, 'ไม่ใช่ address');
  assert.deepEqual(getContractAddress(), { address: null, source: 'none' });
  __setEnvAddressForTests(CHECKSUMMED);
  assert.deepEqual(getContractAddress(), { address: CHECKSUMMED, source: 'env' });
});

test('clearContractAddress ลบค่า user แล้วกลับไปใช้ env', () => {
  __setEnvAddressForTests(CHECKSUMMED);
  setContractAddress(LOWERCASE);
  assert.equal(getContractAddress().source, 'user');
  clearContractAddress();
  assert.deepEqual(getContractAddress(), { address: CHECKSUMMED, source: 'env' });
  assert.equal(globalThis.localStorage.getItem(CONTRACT_ADDRESS_STORAGE_KEY), null);
});

test('subscribe ได้รับแจ้งทั้งตอน set และ clear และหยุดได้ด้วยฟังก์ชันที่คืนมา', () => {
  const seen = [];
  const unsubscribe = subscribe(() => seen.push(getContractAddress().source));
  setContractAddress(CHECKSUMMED);
  clearContractAddress();
  unsubscribe();
  setContractAddress(CHECKSUMMED); // หลังยกเลิกแล้วต้องไม่แจ้งอีก
  assert.deepEqual(seen, ['user', 'none']);
});

test('subscribe ไม่ยิง listener ของคนอื่นหลัง unsubscribe (หลาย listener พร้อมกัน)', () => {
  const first = [];
  const second = [];
  const off1 = subscribe(() => first.push(1));
  const off2 = subscribe(() => second.push(2));
  off2();
  setContractAddress(CHECKSUMMED);
  assert.deepEqual(first, [1]);
  assert.deepEqual(second, []);
  off1();
});
