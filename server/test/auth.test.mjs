import test from 'node:test';
import { getApp, login, api, assert } from './helper.mjs';
import { ethers } from 'ethers';

test('auth: nonce issues EIP-4361 message bound to chain + domain + expiry', async () => {
  const { baseUrl } = await getApp();
  const wallet = ethers.Wallet.createRandom();
  const res = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: ethers.getAddress(wallet.address), chainId: 11155111 }),
  });
  assert.equal(res.status, 200);
  const { nonce, message } = await res.json();
  assert.match(nonce, /^[A-Za-z0-9]{8,32}$/);
  assert.match(message, /Chain ID: 11155111/);
  assert.match(message, /Nonce: /);
  assert.match(message, /Expiration Time: /);
  assert.match(message, /wants you to sign in with your Ethereum account:/);
});

test('auth: rejects bad address and wrong chainId', async () => {
  const { baseUrl } = await getApp();
  let res = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: 'not-an-address' }),
  });
  assert.equal(res.status, 400);
  res = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: ethers.getAddress(ethers.Wallet.createRandom().address), chainId: 1 }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, 'wrong_chain');
});

test('auth: verify issues session; role comes from DB not client', async () => {
  const { baseUrl } = await getApp();
  const vet = await login(baseUrl, 'VET');
  assert.equal(vet.role, 'VET');
  // role snapshot มาจาก DB — แม้ client จะอ้างอะไรก็ตาม สิทธิ์ตาม DB
  const res = await api(baseUrl, vet, 'GET', '/vet/requests');
  assert.equal(res.status, 200); // role VET จาก DB ผ่าน
});

test('auth: nonce replay rejected (used once)', async () => {
  const { baseUrl } = await getApp();
  const wallet = ethers.Wallet.createRandom();
  const address = ethers.getAddress(wallet.address);
  const nres = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address }),
  });
  const { message } = await nres.json();
  const signature = await wallet.signMessage(message);
  const first = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, signature }),
  });
  assert.equal(first.status, 200);
  const second = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, signature }),
  });
  assert.equal(second.status, 401);
  const body = await second.json();
  assert.equal(body.error, 'nonce_replayed');
});

test('auth: tampered message rejected; wrong signer rejected', async () => {
  const { baseUrl } = await getApp();
  const wallet = ethers.Wallet.createRandom();
  const attacker = ethers.Wallet.createRandom();
  const nres = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: ethers.getAddress(wallet.address) }),
  });
  const { message, nonce } = await nres.json();
  // แก้ address ใน message → ต้องไม่ match message ที่ server ออก
  const tampered = message.replace(wallet.address, ethers.getAddress(attacker.address));
  const sig = await wallet.signMessage(tampered);
  const res = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: tampered, signature: sig }),
  });
  assert.equal(res.status, 401);
  // ลงนามด้วย wallet อื่น → invalid_signature (nonce ถูก mark used จากการโจมตีแรกไม่ได้ เพราะ message_mismatch ก่อน mark)
  const nres2 = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: ethers.getAddress(wallet.address) }),
  });
  const { message: message2 } = await nres2.json();
  const wrongSig = await attacker.signMessage(message2);
  const res2 = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: message2, signature: wrongSig }),
  });
  assert.equal(res2.status, 401);
  const body2 = await res2.json();
  assert.equal(body2.error, 'invalid_signature');
  assert.ok(!message2.includes(nonce + 'x'));
});

test('auth: concurrent verify with same nonce yields exactly one session (TOCTOU safe)', async () => {
  const { baseUrl } = await getApp();
  const wallet = ethers.Wallet.createRandom();
  const address = ethers.getAddress(wallet.address);
  const nres = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address }),
  });
  const { message } = await nres.json();
  const signature = await wallet.signMessage(message);
  // ยิง verify พร้อมกัน 2 request ด้วย nonce เดียว
  const results = await Promise.all(
    [1, 2].map(() =>
      fetch(`${baseUrl}/auth/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, signature }),
      }).then(async (r) => ({ status: r.status, body: await r.json() }))
    )
  );
  const ok = results.filter((r) => r.status === 200);
  const replayed = results.filter((r) => r.status === 401 && r.body.error === 'nonce_replayed');
  assert.equal(ok.length, 1, 'exactly one verify succeeds');
  assert.ok(replayed.length >= 1, 'the other gets nonce_replayed');
  // DB ต้องมี session จาก nonce นี้เพียงอันเดียว (มาจาก login อื่นด้วย จึงนับจาก address นี้)
  const { db } = await getApp();
  const user = await db.user.findUnique({ where: { walletAddress: address } });
  const sessions = await db.session.findMany({ where: { userId: user.id } });
  assert.equal(sessions.length, 1, 'only one session created from the single nonce');
});

test('auth: suspended account cannot burn nonce to get session', async () => {
  const { baseUrl, db } = await getApp();
  const wallet = ethers.Wallet.createRandom();
  const address = ethers.getAddress(wallet.address);
  await db.user.create({ data: { walletAddress: address, role: 'OWNER', status: 'suspended' } });
  const nres = await fetch(`${baseUrl}/auth/nonce`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address }),
  });
  const { message } = await nres.json();
  const signature = await wallet.signMessage(message);
  const res = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, signature }),
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, 'account_suspended');
  // nonce ต้องยังไม่ถูก burn — หลัง activate แล้ว verify ซ้ำด้วย nonce เดิมต้องได้
  await db.user.update({ where: { walletAddress: address }, data: { status: 'active' } });
  const res2 = await fetch(`${baseUrl}/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, signature }),
  });
  assert.equal(res2.status, 200, 'nonce must not be burned on suspended login');
});

test('auth: protected endpoint without session returns 401; csrf violation returns 403', async () => {
  const { baseUrl } = await getApp();
  let res = await fetch(`${baseUrl}/pets/me`);
  assert.equal(res.status, 401);

  const user = await login(baseUrl, 'OWNER');
  // ยังไม่ส่ง csrf token → 403 (auth ผ่าน cookie)
  const noCsrf = await fetch(`${baseUrl}/pets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: user.headers.cookie },
    body: JSON.stringify({ name: 'x' }),
  });
  assert.equal(noCsrf.status, 403);
  const body = await noCsrf.json();
  assert.equal(body.error, 'csrf_failed');
});
