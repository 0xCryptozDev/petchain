import test from 'node:test';
import { getApp, login, api, assert, fakePdfBytes } from './helper.mjs';

let chipCounter = 900123000123456;
function nextChip() {
  return String(chipCounter++);
}

test('pets: create pet returns profileDigest for on-chain registerPet; chip encrypted + token', async (t) => {
  const { baseUrl, db } = await getApp();
  const owner = await login(baseUrl, 'OWNER');
  const chip = nextChip();
  const res = await api(baseUrl, owner, 'POST', '/pets', {
    name: 'ข้าวปั้น',
    species: 'cat',
    breed: 'Tabby',
    sex: 'female',
    birthYearApprox: 2022,
    color: 'orange',
    microchipNumber: chip,
  });
  assert.equal(res.status, 201);
  assert.match(res.body.profileDigest, /^0x[0-9a-f]{64}$/);
  assert.equal(res.body.pet.profile.name, 'ข้าวปั้น');
  assert.match(res.body.pet.chip.chipToken, /^0x[0-9a-f]{64}$/);
  // ห้ามเก็บเลขชิปดิบใน DB
  const chipRow = await db.microchip.findFirst({ where: { petId: res.body.pet.id } });
  assert.ok(chipRow.encryptedChip);
  assert.ok(!chipRow.encryptedChip.includes(chip));
  assert.ok(!JSON.stringify(chipRow).includes(chip));
});

test('pets: invalid payload rejected (422) with field details', async () => {
  const { baseUrl } = await getApp();
  const owner = await login(baseUrl, 'OWNER');
  const res = await api(baseUrl, owner, 'POST', '/pets', { name: '', species: 42 });
  assert.equal(res.status, 422);
  assert.equal(res.body.error, 'invalid_pet');
});

test('pets: GET /pets/me lists own pets only', async () => {
  const { baseUrl } = await getApp();
  const a = await login(baseUrl, 'OWNER');
  const b = await login(baseUrl, 'OWNER');
  const chip = nextChip();
  await api(baseUrl, a, 'POST', '/pets', { name: 'A-pet', species: 'dog', microchipNumber: chip });
  const mine = await api(baseUrl, b, 'GET', '/pets/me');
  assert.equal(mine.status, 200);
  assert.ok(!JSON.stringify(mine.body).includes('A-pet'));
  const mineA = await api(baseUrl, a, 'GET', '/pets/me');
  assert.equal(mineA.body.items.length, 1);
  // เจ้าของเห็นเลขชิปของสัตว์ตัวเอง
  assert.equal(mineA.body.items[0].chip.number, chip);
});

test('pets: GET /pets/:id access control — other owner 403, vet allowed', async () => {
  const { baseUrl } = await getApp();
  const a = await login(baseUrl, 'OWNER');
  const b = await login(baseUrl, 'OWNER');
  const vet = await login(baseUrl, 'VET');
  const created = await api(baseUrl, a, 'POST', '/pets', { name: 'Secret', species: 'dog', microchipNumber: nextChip() });
  const petId = created.body.pet.id;

  const forbidden = await api(baseUrl, b, 'GET', `/pets/${petId}`);
  assert.equal(forbidden.status, 403);
  const allowed = await api(baseUrl, vet, 'GET', `/pets/${petId}`);
  assert.equal(allowed.status, 200);
  // vet ไม่เห็นเลขชิปดิบ (เห็นแต่ token)
  assert.equal(allowed.body.chip.number, undefined);
  assert.ok(allowed.body.chip.chipToken);
  const missing = await api(baseUrl, a, 'GET', '/pets/nonexistent-id');
  assert.equal(missing.status, 404);
});

test('pets: evidence upload computes digest + nonce; access authorized only', async (t) => {
  const { baseUrl } = await getApp();
  const a = await login(baseUrl, 'OWNER');
  const b = await login(baseUrl, 'OWNER');
  const created = await api(baseUrl, a, 'POST', '/pets', { name: 'Evidence-Pet', species: 'dog' });
  const petId = created.body.pet.id;

  const up = await api(baseUrl, a, 'POST', `/pets/${petId}/evidence`, {
    type: 'ADOPTION',
    fileBase64: fakePdfBytes(),
    mimeType: 'application/pdf',
    fileName: 'adoption.pdf',
  });
  assert.equal(up.status, 201);
  assert.match(up.body.evidence.digest, /^0x[0-9a-f]{64}$/);

  const bRead = await fetch(`${baseUrl}/evidence/${up.body.evidence.id}`, { headers: { cookie: b.headers.cookie } });
  assert.equal(bRead.status, 403);
  const aRead = await fetch(`${baseUrl}/evidence/${up.body.evidence.id}`, {
    headers: { cookie: a.headers.cookie, 'x-csrf-token': a.csrfToken },
  });
  // GET ผ่าน cookie — ไม่ใช่ mutating method จึงไม่ต้อง csrf
  assert.equal(aRead.status, 200);
  assert.equal(aRead.headers.get('cache-control'), 'private, no-store');
  assert.equal(aRead.headers.get('x-content-type-options'), 'nosniff');
  assert.ok((await aRead.arrayBuffer()).byteLength > 0);

  const bad = await api(baseUrl, a, 'POST', `/pets/${petId}/evidence`, {
    type: 'ADOPTION',
    fileBase64: fakePdfBytes(),
    mimeType: 'application/x-msdownload',
  });
  assert.equal(bad.status, 422);

  // ชื่อไฟล์ไทย/quote ต้องไม่ทำ Content-Disposition throw (RFC 5987 filename*)
  const thaiName = 'หลักฐานรับเลี้ยง "ฉบับจริง" 1.pdf';
  const th = await api(baseUrl, a, 'POST', `/pets/${petId}/evidence`, {
    type: 'ADOPTION', fileBase64: fakePdfBytes('ไทย'), mimeType: 'application/pdf', fileName: thaiName,
  });
  assert.equal(th.status, 201);
  const thRead = await fetch(`${baseUrl}/evidence/${th.body.evidence.id}`, { headers: { cookie: a.headers.cookie } });
  assert.equal(thRead.status, 200);
  const disposition = thRead.headers.get('content-disposition');
  assert.ok(disposition.includes("filename*=UTF-8''"), 'must include RFC 5987 filename*');
  assert.ok(disposition.includes(encodeURIComponent(thaiName)), 'original Thai name preserved in filename*');
  assert.ok(!/[^\x20-\x7E]/.test(disposition.match(/filename="([^"]*)"/)?.[1] ?? ''), 'ASCII fallback contains no non-ASCII');
});
