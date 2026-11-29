import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVerifyToken, buildVerifyUrl } from '../src/features/public/verify-token.js';

test('แยก token จาก query string มาตรฐาน pet + v', () => {
  assert.deepEqual(parseVerifyToken('pet=1&v=2'), { ok: true, petId: '1', cardVersion: '2' });
});

test('แยก token จาก URL เต็มของระบบ', () => {
  const result = parseVerifyToken('https://petchain.example/verify?pet=42&v=3');
  assert.equal(result.ok, true);
  assert.equal(result.petId, '42');
  assert.equal(result.cardVersion, '3');
});

test('รับ id param สำรอง id/petId', () => {
  assert.equal(parseVerifyToken('?id=7').petId, '7');
  assert.equal(parseVerifyToken('?petId=9').petId, '9');
});

test('รับรหัสแบบ PC-0001 ที่กรอกเอง', () => {
  assert.deepEqual(parseVerifyToken('PC-0001'), { ok: true, petId: '1', cardVersion: null });
  assert.deepEqual(parseVerifyToken('pc 12'.replace(' ', '-')), { ok: true, petId: '12', cardVersion: null });
});

test('ไม่มีรุ่นบัตร → cardVersion เป็น null แต่ยังตรวจได้', () => {
  const result = parseVerifyToken('https://petchain.example/verify?pet=5');
  assert.equal(result.ok, true);
  assert.equal(result.cardVersion, null);
});

test('ปฏิเสธ pet=0, ติดลบ, ทศนิยม, ข้อความ', () => {
  assert.equal(parseVerifyToken('?pet=0').ok, false);
  assert.equal(parseVerifyToken('?pet=-3').ok, false);
  assert.equal(parseVerifyToken('?pet=1.5').ok, false);
  assert.equal(parseVerifyToken('?pet=abc').ok, false);
  assert.equal(parseVerifyToken('abc').ok, false);
});

test('ปฏิเสธ v ที่ไม่ใช่ตัวเลข', () => {
  assert.equal(parseVerifyToken('?pet=1&v=x').ok, false);
});

test('ปฏิเสธ input ว่างและยาวผิดปกติ', () => {
  assert.equal(parseVerifyToken('').ok, false);
  assert.equal(parseVerifyToken('   ').ok, false);
  assert.equal(parseVerifyToken('a'.repeat(600)).ok, false);
});

test('URL ที่ไม่มี query ไม่ผ่าน', () => {
  assert.equal(parseVerifyToken('https://petchain.example/verify').ok, false);
});

test('buildVerifyUrl สร้างลิงก์ที่ parse ย้อนกลับได้', () => {
  const url = buildVerifyUrl('https://petchain.example/', '7', 2);
  assert.equal(url, 'https://petchain.example/verify?pet=7&v=2');
  const parsed = parseVerifyToken(url);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.petId, '7');
  assert.equal(parsed.cardVersion, '2');
});

test('buildVerifyUrl ปฏิเสธ id/version ไม่ถูกต้อง', () => {
  assert.throws(() => buildVerifyUrl('https://x.test', '0', 1));
  assert.throws(() => buildVerifyUrl('https://x.test', '3', -1));
});
