import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticate } from '../src/features/owner/auth-handshake.js';

// SIWE message ที่ผ่าน validateChallenge — รูปแบบเดียวกับที่ backend ต้องออก
// (docs/vet-admin-integration.md) — ยังไม่ได้เทสต์กับ backend จริง (ยัง 501)
const ACCOUNT = '0x1111111111111111111111111111111111111111';
const HOST = '127.0.0.1:5173';
const ORIGIN = 'http://127.0.0.1:5173';

function siweMessage({
  uri = ORIGIN,
  chainId = '11155111',
  nonce = 'abcdef123456',
  issuedAt = new Date(),
  expiresAt = new Date(Date.now() + 5 * 60 * 1000),
} = {}) {
  return [
    `${HOST} wants you to sign in with your Ethereum account:`,
    ACCOUNT,
    '',
    `URI: ${uri}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${expiresAt.toISOString()}`,
  ].join('\n');
}

const base = {
  account: ACCOUNT,
  chainId: 11155111,
  domain: HOST,
  origin: ORIGIN,
  requestNonce: async (body) => {
    assert.equal(body.address, ACCOUNT);
    assert.equal(body.chainId, 11155111);
    assert.equal(body.domain, HOST);
    return { nonce: 'abcdef123456', message: siweMessage() };
  },
  signMessage: async (message) => `sig:${message.length}`,
  requestVerify: async (body) => {
    assert.equal(body.signature, `sig:${siweMessage().length}`);
    return { csrfToken: 'csrf-123' };
  },
};

test('handshake สำเร็จคืน csrfToken และลงนามข้อความจาก API เท่านั้น', async () => {
  let signed = null;
  const csrf = await authenticate({
    ...base,
    signMessage: async (message) => {
      signed = message;
      return 'sig';
    },
    requestVerify: async () => ({ csrfToken: 'csrf-123' }),
  });
  assert.equal(csrf, 'csrf-123');
  assert.match(signed, /^127\.0\.0\.1:5173 wants you to sign in/);
});

test('wallet เปลี่ยนก่อนลงนาม → ยกเลิกโดยไม่ sign', async () => {
  let signed = false;
  await assert.rejects(
    authenticate({
      ...base,
      signMessage: async () => {
        signed = true;
        return 'sig';
      },
      isUnchanged: async () => false,
    }),
    /เปลี่ยนก่อนลงนาม/,
  );
  assert.equal(signed, false);
});

test('wallet เปลี่ยนระหว่างลงนาม → ไม่ส่งให้ /auth/verify', async () => {
  let verified = 0;
  let signedDone = false;
  await assert.rejects(
    authenticate({
      ...base,
      signMessage: async () => {
        signedDone = true; // เลียนแบบ chainChanged มาระหว่าง sign
        return 'sig';
      },
      requestVerify: async () => {
        verified++;
        return { csrfToken: 'csrf' };
      },
      isUnchanged: async () => !signedDone,
    }),
    /เปลี่ยนระหว่างลงนาม/,
  );
  assert.equal(verified, 0);
});

test('challenge จาก API ไม่ตรง domain/chain → ปฏิเสธทันที', async () => {
  await assert.rejects(
    authenticate({
      ...base,
      requestNonce: async () => ({
        nonce: 'abcdef123456',
        message: siweMessage({ uri: 'https://evil.example' }),
      }),
    }),
    /ข้อความเข้าสู่ระบบไม่ตรง/,
  );
  await assert.rejects(
    authenticate({
      ...base,
      requestNonce: async () => ({
        nonce: 'abcdef123456',
        message: siweMessage({ chainId: '1' }),
      }),
    }),
    /ข้อความเข้าสู่ระบบไม่ตรง/,
  );
});

test('/auth/verify ไม่คืน csrfToken → ปฏิเสธ session', async () => {
  await assert.rejects(
    authenticate({ ...base, requestVerify: async () => ({}) }),
    /Session จาก API ไม่ครบถ้วน/,
  );
  await assert.rejects(
    authenticate({ ...base, requestVerify: async () => ({ csrfToken: '' }) }),
    /Session จาก API ไม่ครบถ้วน/,
  );
});
