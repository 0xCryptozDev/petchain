/**
 * Test helper — สร้าง app บน ephemeral port + user/session utilities
 * ใช้ sqlite จาก test-setup (TEST_DATABASE_URL)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ethers } from 'ethers';
import { createApp } from '../src/index.js';

const TEST_DATABASE_URL = 'file:' + process.cwd().replace(/\\/g, '/') + '/test.db';
process.env.TEST_DATABASE_URL = TEST_DATABASE_URL;
process.env.CHIP_HMAC_KEY = process.env.CHIP_HMAC_KEY || 'test-chip-hmac-key-0123456789abcdef-0123456789';
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-session-secret-0123456789abcdef-0123456789';
process.env.NODE_ENV = 'test';
process.env.STORAGE_DIR = process.env.STORAGE_DIR || process.cwd() + '/.test-storage';
// contract address จำลองรูปแบบถูกต้อง (ไม่ใช่ address deploy จริง — ใช้เฉพาะ mock provider ในเทสต์)
process.env.CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS || '0x' + 'ab'.repeat(20);

let cached = null;
let cleanupRegistered = false;

export async function getApp() {
  if (cached) return cached;
  const { app, db, config } = createApp({});
  await new Promise((resolve) => {
    const server = app.listen(0, () => {
      cached = { app, db, config, server, baseUrl: `http://127.0.0.1:${server.address().port}` };
      resolve();
    });
  });
  if (!cleanupRegistered) {
    cleanupRegistered = true;
    // ปิด server + db เมื่อ test file จบ กัน handle ค้างทำ node --test ไม่ exit
    test.after(async () => {
      await closeApp();
    });
  }
  return cached;
}

export async function closeApp() {
  if (cached) {
    await new Promise((resolve) => cached.server.close(resolve));
    await cached.db.$disconnect();
    cached = null;
  }
}

/** wallet สุ่ม + login ผ่าน /auth/nonce + /auth/verify จริงทุกครั้ง */
export async function login(baseUrl, role = null) {
  const wallet = ethers.Wallet.createRandom();
  const address = ethers.getAddress(wallet.address);
  if (role) {
    // ตั้ง role ใน DB โดยตรง (server ต้องอ่านจาก DB เสมอ)
    const { PrismaClient } = await import('@prisma/client');
    const tmp = new PrismaClient();
    try {
      await tmp.user.upsert({ where: { walletAddress: address }, update: { role }, create: { walletAddress: address, role, status: 'active' } });
    } finally {
      await tmp.$disconnect();
    }
  }
  const res = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, chainId: 11155111 }),
  });
  assert.equal(res.status, 200, 'nonce request should succeed');
  const { message } = await res.json();
  const signature = await wallet.signMessage(message);
  const vres = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, signature }),
  });
  assert.equal(vres.status, 200, 'verify should succeed');
  const { csrfToken, token: _none } = await vres.json();
  // cookie จาก Set-Cookie
  const cookie = (vres.headers.get('set-cookie') || '').split(';')[0];
  return {
    wallet,
    address,
    role: role || 'OWNER',
    csrfToken,
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrfToken },
  };
}

export async function api(baseUrl, user, method, path, body = null) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: user.headers,
    body: body === null ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json, headers: res.headers };
}

/** base64 helper สำหรับไฟล์หลักฐานจำลอง */
export function fakePdfBytes(text = 'petchain test evidence') {
  return Buffer.from(`%PDF-1.4 ${text}`, 'utf8').toString('base64');
}

export const OWNER_A = null;
export { assert };
