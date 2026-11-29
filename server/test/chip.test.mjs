import test from 'node:test';
import { assert } from './helper.mjs';
import { normalizeChipNumber, assertChipNumber, chipTokenFor, encryptChip, decryptChip, chipMatches } from '../src/lib/chip.js';

const KEY = 'unit-test-key-0123456789abcdef0123456789abcdef';

test('chip: normalization trims separators/case consistently', () => {
  assert.equal(normalizeChipNumber(' 900-123 000.123456 '), '900123000123456');
  assert.equal(normalizeChipNumber('abc-def-ghi'), 'ABCDEFGHI');
  assert.throws(() => assertChipNumber('999'), (e) => e.code === 'invalid_microchip' && e.status === 422);
  assert.throws(() => assertChipNumber('has!special'), (e) => e.code === 'invalid_microchip');
  assert.equal(assertChipNumber('900123000123456'), '900123000123456');
});

test('chip: HMAC token deterministic (same chip+key → same bytes32)', () => {
  const t1 = chipTokenFor(KEY, '900123000123456');
  const t2 = chipTokenFor(KEY, ' 900-123 000123456 '); // คนละรูปแบบ input เลขเดียวกัน
  assert.match(t1, /^0x[0-9a-f]{64}$/);
  assert.equal(t1, t2);
  assert.notEqual(t1, chipTokenFor(KEY, '900123000654321'));
  assert.notEqual(t1, chipTokenFor(KEY + 'x', '900123000123456')); // คนละ key → คนละ token
});

test('chip: AES-GCM encrypt/decrypt roundtrip, ciphertext not containing raw number', () => {
  const raw = '900123000123456';
  const enc1 = encryptChip(KEY, raw);
  const enc2 = encryptChip(KEY, raw);
  assert.notEqual(enc1, enc2); // iv สุ่ม → ciphertext ต่างกันทุกครั้ง
  assert.ok(!Buffer.from(enc1, 'base64').toString('latin1').includes(raw));
  assert.equal(decryptChip(KEY, enc1), raw);
  assert.equal(decryptChip(KEY, enc2), raw);
});

test('chip: chipMatches compares via HMAC without decrypting', () => {
  const microchip = { chipToken: chipTokenFor(KEY, '900123000123456') };
  assert.equal(chipMatches(KEY, '900123000123456', microchip), true);
  assert.equal(chipMatches(KEY, '900123000654321', microchip), false);
});
