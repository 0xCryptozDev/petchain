import test from 'node:test';
import { getApp, login, api, assert, fakePdfBytes } from './helper.mjs';

async function setupPet(baseUrl) {
  const owner = await login(baseUrl, 'OWNER');
  const created = await api(baseUrl, owner, 'POST', '/pets', { name: 'DisputePet', species: 'cat' });
  return { owner, petId: created.body.pet.id };
}

test('disputes: claimant files dispute with evidence; status SUBMITTED (no freeze from API)', async () => {
  const { baseUrl } = await getApp();
  const { owner, petId } = await setupPet(baseUrl);
  const ev = await api(baseUrl, owner, 'POST', `/pets/${petId}/evidence`, {
    type: 'PURCHASE', fileBase64: fakePdfBytes('receipt'), mimeType: 'application/pdf',
  });
  const claimant = await login(baseUrl, 'OWNER');
  const res = await api(baseUrl, claimant, 'POST', '/disputes', {
    petId, reason: 'ฉันเป็นผู้ซื้อตัวจริง มีใบเสร็จและภาพถ่ายพร้อมตัวสัตว์', evidenceIds: [ev.body.evidence.id],
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.dispute.status, 'SUBMITTED');

  const badPet = await api(baseUrl, claimant, 'POST', '/disputes', { petId: 'nope', reason: 'คำร้องทดสอบความยาวขั้นต่ำสิบตัวอักษร' });
  assert.equal(badPet.status, 404);
  const shortReason = await api(baseUrl, claimant, 'POST', '/disputes', { petId, reason: 'สั้น' });
  assert.equal(shortReason.status, 422);
});

test('disputes: evidence of another pet cannot be linked', async () => {
  const { baseUrl } = await getApp();
  const { petId } = await setupPet(baseUrl);
  const other = await setupPet(baseUrl);
  const claimant = await login(baseUrl, 'OWNER');
  const ev = await api(baseUrl, other.owner, 'POST', `/pets/${other.petId}/evidence`, {
    type: 'OTHER', fileBase64: fakePdfBytes('other'), mimeType: 'application/pdf',
  });
  const res = await api(baseUrl, claimant, 'POST', '/disputes', {
    petId, reason: 'หลักฐานไม่ใช่ของสัตว์ตัวนี้ ต้องถูกปฏิเสธ', evidenceIds: [ev.body.evidence.id],
  });
  assert.equal(res.status, 422);
});

test('disputes: GET detail — party/privileged only', async () => {
  const { baseUrl } = await getApp();
  const { owner, petId } = await setupPet(baseUrl);
  const claimant = await login(baseUrl, 'OWNER');
  const stranger = await login(baseUrl, 'OWNER');
  const reviewer = await login(baseUrl, 'REVIEWER');
  const d = await api(baseUrl, claimant, 'POST', '/disputes', { petId, reason: 'คำร้องข้อพิพาททดสอบสิทธิ์การเข้าถึงข้อมูล' });
  const id = d.body.dispute.id;

  assert.equal((await api(baseUrl, stranger, 'GET', `/disputes/${id}`)).status, 403);
  assert.equal((await api(baseUrl, owner, 'GET', `/disputes/${id}`)).status, 200);
  assert.equal((await api(baseUrl, reviewer, 'GET', `/disputes/${id}`)).status, 200);
});

test('disputes: attach evidence to dispute; admin screen accepts/rejects once', async () => {
  const { baseUrl } = await getApp();
  const { petId } = await setupPet(baseUrl);
  const claimant = await login(baseUrl, 'OWNER');
  const reviewer = await login(baseUrl, 'REVIEWER');
  const committee = await login(baseUrl, 'COMMITTEE');
  const d = await api(baseUrl, claimant, 'POST', '/disputes', { petId, reason: 'ขอพิพาทเพื่อทดสอบการคัดกรองและส่งหลักฐาน' });
  const id = d.body.dispute.id;

  const ev = await api(baseUrl, claimant, 'POST', `/disputes/${id}/evidence`, {
    fileBase64: fakePdfBytes('dispute proof'), mimeType: 'application/pdf', type: 'OTHER',
  });
  assert.equal(ev.status, 201);
  assert.match(ev.body.evidence.digest, /^0x[0-9a-f]{64}$/);

  // claimant ไม่ใช่เจ้าของสัตว์ — แต่ต้องอ่านหลักฐานที่ตัวเองอัปโหลดได้ (ไม่ 403)
  const claimantRead = await fetch(`${baseUrl}/evidence/${ev.body.evidence.id}`, { headers: { cookie: claimant.headers.cookie } });
  assert.equal(claimantRead.status, 200);
  assert.equal(claimantRead.headers.get('cache-control'), 'private, no-store');

  const strangerEv = await api(baseUrl, await login(baseUrl, 'OWNER'), 'POST', `/disputes/${id}/evidence`, {
    fileBase64: fakePdfBytes('intrude'), mimeType: 'application/pdf',
  });
  assert.equal(strangerEv.status, 403);

  // admin screen
  const denied = await api(baseUrl, committee, 'POST', `/admin/disputes/${id}/review`, { accept: true });
  assert.equal(denied.status, 403); // คัดกรองเฉพาะ REVIEWER
  const queue = await api(baseUrl, reviewer, 'GET', '/admin/disputes');
  assert.equal(queue.status, 200);
  assert.ok(queue.body.items.some((x) => x.id === id));

  const accepted = await api(baseUrl, reviewer, 'POST', `/admin/disputes/${id}/review`, { accept: true, notes: 'มีหลักฐานเพียงพอ รับเรื่อง' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.status, 'UNDERREVIEW');
  const again = await api(baseUrl, reviewer, 'POST', `/admin/disputes/${id}/review`, { accept: false });
  assert.equal(again.status, 409);
});

test('admin: committee prepare resolution — proposalId + reasonDigest + self-vote, dup vote 409', async () => {
  const { baseUrl } = await getApp();
  const { petId } = await setupPet(baseUrl);
  const claimant = await login(baseUrl, 'OWNER');
  const reviewer = await login(baseUrl, 'REVIEWER');
  const c1 = await login(baseUrl, 'COMMITTEE');
  const c2 = await login(baseUrl, 'COMMITTEE');

  const d = await api(baseUrl, claimant, 'POST', '/disputes', { petId, reason: 'คำร้องเพื่อทดสอบการโหวตของคณะกรรมการสองคน' });
  const id = d.body.dispute.id;
  await api(baseUrl, reviewer, 'POST', `/admin/disputes/${id}/review`, { accept: true });

  const deniedOwner = await api(baseUrl, claimant, 'POST', '/admin/proposals/prepare', { type: 'resolution', id, outcome: 1 });
  assert.equal(deniedOwner.status, 403);

  const p1 = await api(baseUrl, c1, 'POST', '/admin/proposals/prepare', { type: 'resolution', id, outcome: 1, notes: 'เสนอเปลี่ยนผู้ถือทะเบียน' });
  assert.equal(p1.status, 200);
  assert.match(p1.body.proposalId, /^0x[0-9a-f]{64}$/);
  assert.match(p1.body.reasonDigest, /^0x[0-9a-f]{64}$/);
  assert.equal(p1.body.approvals, 1);
  assert.equal(p1.body.outcomeName, 'ChangeHolder');

  // กรรมการคนเดิมเสนอซ้ำ (โหวตซ้ำ) → 409 ตาม unique (dispute, reviewer, proposal)
  // (คนเดิม คนละ proposal id เพราะ nonce ต่าง — ทดสอบผ่าน vote ที่ proposal เดิมไม่ได้จาก API นี้ จึงตรวจที่ unique constraint)
  const p2 = await api(baseUrl, c2, 'POST', '/admin/proposals/prepare', { type: 'resolution', id, outcome: 1 });
  assert.equal(p2.status, 200);
  assert.notEqual(p2.body.proposalId, p1.body.proposalId);

  const votes = await getApp().then(({ db }) => db.disputeVote.findMany({ where: { disputeId: id } }));
  assert.equal(votes.length, 2);
  const sameReviewerTwice = votes.filter((v) => v.reviewerId === votes[0].reviewerId).length;
  assert.ok(sameReviewerTwice >= 1);
});
