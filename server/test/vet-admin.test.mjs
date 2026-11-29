import test from 'node:test';
import { getApp, login, api, assert, fakePdfBytes } from './helper.mjs';
import { chipTokenFor } from '../src/lib/chip.js';

let chipCounter = 100987000654321;
/** ชิป unique ต่อเคส — กัน chip_token unique constraint ชนกันข้ามเทสต์ */
function nextChip() {
  return String(chipCounter++);
}

async function setupPetWithChip(baseUrl) {
  const owner = await login(baseUrl, 'OWNER');
  const chip = nextChip();
  const created = await api(baseUrl, owner, 'POST', '/pets', {
    name: 'VetFlow', species: 'dog', microchipNumber: chip,
  });
  const petId = created.body.pet.id;
  await api(baseUrl, owner, 'POST', `/pets/${petId}/evidence`, {
    type: 'CHIP_IMPLANT', fileBase64: fakePdfBytes('chip doc'), mimeType: 'application/pdf',
  });
  return { owner, petId, chip };
}

test('vet: queue requires VET role from DB', async () => {
  const { baseUrl } = await getApp();
  const owner = await login(baseUrl, 'OWNER');
  const vet = await login(baseUrl, 'VET');
  const denied = await api(baseUrl, owner, 'GET', '/vet/requests');
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error, 'forbidden');
  const ok = await api(baseUrl, vet, 'GET', '/vet/requests');
  assert.equal(ok.status, 200);
  assert.ok(Array.isArray(ok.body.items));
});

test('vet: review returns chipToken (HMAC, deterministic) + evidenceDigest for on-chain verifyAnimal', async () => {
  const { baseUrl, config } = await getApp();
  const { petId, chip } = await setupPetWithChip(baseUrl);
  const vet = await login(baseUrl, 'VET');

  // chipRead แต่ไม่ส่งเลขชิป → 422
  const bad = await api(baseUrl, vet, 'POST', `/vet/requests/${petId}/review`, { inspected: true, chipRead: true });
  assert.equal(bad.status, 422);

  const res = await api(baseUrl, vet, 'POST', `/vet/requests/${petId}/review`, {
    inspected: true, chipRead: true, microchipNumber: chip, notes: 'ตรวจตัวจริง',
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.chipToken, chipTokenFor(config.chipHmacKey, chip));
  assert.match(res.body.evidenceDigest, /^0x[0-9a-f]{64}$/);

  // รับรองซ้ำ → 409
  const dup = await api(baseUrl, vet, 'POST', `/vet/requests/${petId}/review`, {
    inspected: true, chipRead: true, microchipNumber: chip,
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'already_verified');
});

test('vet: read chip mismatching registered chip → 409 chip_mismatch', async () => {
  const { baseUrl } = await getApp();
  const { petId } = await setupPetWithChip(baseUrl);
  const vet = await login(baseUrl, 'VET');
  const res = await api(baseUrl, vet, 'POST', `/vet/requests/${petId}/review`, {
    inspected: true, chipRead: true, microchipNumber: '900999999999999',
  });
  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'chip_mismatch');
});

test('vet: same chip cannot be bound to a second registration', async () => {
  const { baseUrl } = await getApp();
  const owner = await login(baseUrl, 'OWNER');
  const shared = nextChip();
  const petA = await api(baseUrl, owner, 'POST', '/pets', { name: 'A', species: 'dog', microchipNumber: shared });
  assert.equal(petA.status, 201);
  // chipToken unique ตาม schema — ชิปเดียวกันผูกกับทะเบียนที่สองไม่ได้ (Project.md §9 invariant)
  const petB = await api(baseUrl, owner, 'POST', '/pets', { name: 'B', species: 'dog', microchipNumber: shared });
  assert.equal(petB.status, 409);
  assert.equal(petB.body.error, 'conflict');
});

test('admin: queue + ownership review returns evidenceDigest; suspend records internally', async () => {
  const { baseUrl } = await getApp();
  const { petId } = await setupPetWithChip(baseUrl);
  const reviewer = await login(baseUrl, 'REVIEWER');
  const committee = await login(baseUrl, 'COMMITTEE');

  const denied = await api(baseUrl, committee, 'GET', '/admin/requests');
  assert.equal(denied.status, 403);
  const ok = await api(baseUrl, reviewer, 'GET', '/admin/requests');
  assert.equal(ok.status, 200);
  assert.ok(ok.body.items.some((p) => p.id === petId));

  const res = await api(baseUrl, reviewer, 'POST', `/admin/requests/${petId}/review`, { reviewed: true });
  assert.equal(res.status, 200);
  assert.match(res.body.evidenceDigest, /^0x[0-9a-f]{64}$/);
  const dup = await api(baseUrl, reviewer, 'POST', `/admin/requests/${petId}/review`, { reviewed: true });
  assert.equal(dup.status, 409);

  const pet2 = (await setupPetWithChip(baseUrl)).petId;
  const emptyNotes = await api(baseUrl, reviewer, 'POST', `/admin/requests/${pet2}/review`, { action: 'suspendRegistration', suspended: true, notes: '' });
  assert.equal(emptyNotes.status, 422); // suspend ต้องมีเหตุผล
  const susp = await api(baseUrl, reviewer, 'POST', `/admin/requests/${pet2}/review`, { action: 'suspendRegistration', suspended: true, notes: 'พบหลักฐานขัดแย้ง ระงับรอตรวจ' });
  assert.equal(susp.status, 200);
  assert.deepEqual(susp.body, {});
});
