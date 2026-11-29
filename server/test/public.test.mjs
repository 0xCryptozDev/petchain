import test from 'node:test';
import { getApp, login, api, assert, fakePdfBytes } from './helper.mjs';
import { PrismaClient } from '@prisma/client';

test('public: card endpoint returns minimal data, no personal data leakage', async (t) => {
  const { baseUrl } = await getApp();
  const owner = await login(baseUrl, 'OWNER');
  const SECRET_CHIP = '900555000111222';
  const created = await api(baseUrl, owner, 'POST', '/pets', {
    name: 'ขนมคลุกรอก', species: 'dog', microchipNumber: SECRET_CHIP,
  });
  const petId = created.body.pet.id;

  // ใส่ onchainId + ออกบัตร v1 ผ่าน DB จำลอง (บนจริงมาจาก contract tx)
  const tmp = new PrismaClient();
  let onchainId;
  try {
    await tmp.pet.update({ where: { id: petId }, data: { onchainId: 4242n } });
    await tmp.card.create({ data: { petId, version: 1, txHash: null } });
  } finally {
    await tmp.$disconnect();
  }
  onchainId = '4242';

  const res = await fetch(`${baseUrl}/public/cards/${onchainId}/1`);
  assert.equal(res.status, 200);
  const text = await res.text();
  const body = JSON.parse(text);
  assert.equal(body.petId, onchainId);
  assert.equal(body.version, 1);
  assert.equal(body.pet.name, 'ขนมคลุกรอก');

  // ห้ามหลอข้อมูลส่วนตัว: wallet, เลขชิป, หลักฐาน, digest, notes
  assert.ok(!text.includes(owner.address.toLowerCase()), 'no owner wallet');
  assert.ok(!text.includes(owner.address), 'no owner wallet checksum');
  assert.ok(!text.includes(SECRET_CHIP), 'no raw chip number');
  assert.ok(!text.includes('chipToken'), 'no chip token');
  assert.ok(!text.includes('evidence'), 'no evidence');
  assert.ok(!text.includes('digest'), 'no digest');
  assert.deepEqual(Object.keys(body.card).sort(), ['issuedAt', 'txHash']);

  // 404 กรณีไม่มีบัตร/เวอร์ชันไม่มี
  const noCard = await fetch(`${baseUrl}/public/cards/${onchainId}/9`);
  assert.equal(noCard.status, 404);
  const noPet = await fetch(`${baseUrl}/public/cards/999999/1`);
  assert.equal(noPet.status, 404);
  const badId = await fetch(`${baseUrl}/public/cards/0xdead/1`);
  assert.equal(badId.status, 400);
});
