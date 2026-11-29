import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cardStatusInfo,
  canTransfer,
  enumName,
  pcId,
  shortAddress,
  transferBlockReason,
  transferExpiry,
} from '../src/features/shared/registry-format.js';

test('enumName แปลงค่าจาก contract (number/bigint) เป็นชื่อตามลำดับ PetChain.sol', () => {
  assert.equal(enumName('registration', 0), 'Pending');
  assert.equal(enumName('registration', 2n), 'Suspended');
  assert.equal(enumName('lost', 1), 'Missing');
  assert.equal(enumName('transfer', 1), 'Pending');
  assert.equal(enumName('dispute', 3), 'Resolved');
});

test('enumName ค่านอกช่วงเป็น Unknown และมิติไม่รู้จัก throw', () => {
  assert.equal(enumName('identity', 99), 'Unknown');
  assert.equal(enumName('identity', -1), 'Unknown');
  assert.throws(() => enumName('nope', 0));
});

test('cardStatusInfo ตาม getCardStatus 0–3', () => {
  assert.equal(cardStatusInfo(0).key, 'Valid');
  assert.equal(cardStatusInfo(1).key, 'Suspended');
  assert.equal(cardStatusInfo(2).key, 'Revoked');
  assert.equal(cardStatusInfo(3).key, 'NoCard');
  assert.equal(cardStatusInfo(7).key, 'Unknown');
});

test('pcId จัดรูปเลขทะเบียน 4 หลัก', () => {
  assert.equal(pcId(1), 'PC-0001');
  assert.equal(pcId('42'), 'PC-0042');
  assert.equal(pcId(12345), 'PC-12345');
  assert.throws(() => pcId(0)); // ตาม requireId ของระบบ: ต้องเป็นจำนวนเต็มบวก
  assert.throws(() => pcId(-2));
  assert.throws(() => pcId('x'));
});

test('shortAddress ย่อ wallet แต่คง address สั้นไว้ทั้งยาว', () => {
  const full = '0x1111111111111111111111111111111111111111';
  assert.equal(shortAddress(full), '0x1111…1111');
  assert.equal(shortAddress('0x123456'), '0x123456');
  assert.equal(shortAddress(undefined), '');
});

test('canTransfer ห้ามโอนเมื่อ Missing/Suspended/Revoked/Deceased/Disputed (Project.md §6)', () => {
  const ok = { ownership: 'Verified', registration: 'Active', lost: 'Normal' };
  assert.equal(canTransfer(ok), true);
  assert.equal(canTransfer({ ...ok, lost: 'Missing' }), false);
  assert.equal(canTransfer({ ...ok, registration: 'Suspended' }), false);
  assert.equal(canTransfer({ ...ok, registration: 'Revoked' }), false);
  assert.equal(canTransfer({ ...ok, registration: 'Deceased' }), false);
  assert.equal(canTransfer({ ...ok, ownership: 'Disputed' }), false);
  // รอรับรอง (Pending/Pending/Normal) ยังไม่ถูก block โดยกฎ §6 — contract ตรวจซ้ำอีกชั้น
  assert.equal(canTransfer({ ownership: 'Pending', registration: 'Pending', lost: 'Normal' }), true);
});

test('transferBlockReason ให้เหตุผลตรงเหตุและว่างเมื่อโอนได้', () => {
  const ok = { ownership: 'Verified', registration: 'Active', lost: 'Normal' };
  assert.equal(transferBlockReason(ok), '');
  assert.match(transferBlockReason({ ...ok, lost: 'Missing' }), /สัตว์หาย/);
  assert.match(transferBlockReason({ ...ok, ownership: 'Disputed' }), /ข้อพิพาท/);
  assert.match(transferBlockReason({ ...ok, registration: 'Suspended' }), /ระงับ/);
});

test('transferExpiry ตัดสินหมดอายุจากวินาที (uint64) และรองรับค่าว่าง', () => {
  const now = 1_700_000_000;
  assert.equal(transferExpiry(0, now).label, 'ไม่กำหนดวันหมดอายุ');
  const past = transferExpiry(now - 10, now);
  assert.equal(past.expired, true);
  assert.match(past.label, /หมดอายุแล้ว/);
  const future = transferExpiry(now + 3600, now);
  assert.equal(future.expired, false);
  assert.match(future.label, /หมดอายุ/);
});
