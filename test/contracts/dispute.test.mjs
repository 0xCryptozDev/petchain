// dispute.test.mjs — T11, T12, T14–T19: ข้อพิพาท, freeze, resolution 2-in-3 (+ edge case ที่ค้นพบเอง)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPetChain, seedFullyVerifiedPet, expectRevert, assertEvent, assertNoEvent, b32, revertText } from './harness/setup.mjs';

const HOUR = 3600n;

/** seed: pet เต็มสิทธิ์ + dispute ที่ถูกรับเรื่อง (UnderReview/frozen) */
async function seedDisputedPet(h, { claimant = 'ownerB', chipText = 'CHIP-D', pendingTransferTo = null } = {}) {
  const petId = await seedFullyVerifiedPet(h, { chipText });
  if (pendingTransferTo) {
    await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel[pendingTransferTo].address, h.chain.ts + HOUR]);
  }
  await h.pc.write(h.byLabel[claimant].address, 'openDispute', [petId, b32(`evidence-${chipText}`)]);
  await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [1n, true]);
  return petId;
}

test('T11 — ข้อพิพาทไม่ freeze ทันที: openDispute → Submitted, frozen = false', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T11' });

  const open = await h.pc.write(h.byLabel.ownerB.address, 'openDispute', [petId, b32('evd')]);
  if (!open.ok) throw new Error(`openDispute reverted: ${revertText(open)}`);
  assert.equal(open.value, 1n, 'disputeId = 1');
  assertEvent(t, open, 'DisputeOpened', { disputeId: 1n, petId, claimant: h.byLabel.ownerB.address });

  const d = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [1n]);
  assert.equal(d.value[2], 1, 'status = Submitted');
  assert.equal(d.value[3], false, 'ยังไม่ frozen');

});

test('T11b — openDispute evidenceDigest ว่าง ต้อง revert InvalidStatus', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T11B' });
  await expectRevert(t, h, 'ownerB', 'openDispute', [petId, b32('')], { name: 'InvalidStatus' });
  // dispute ไม่ถูกสร้าง
  await expectRevert(t, h, 'stranger', 'getDispute', [1n], { name: 'DisputeNotFound' });
});

test('T12 — รับเรื่องแล้ว freeze: reviewDispute(accept=true) → UnderReview + ownership Disputed + โอนไม่ได้', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T12' });
  await h.pc.write(h.byLabel.ownerB.address, 'openDispute', [petId, b32('evd')]);

  const rev = await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [1n, true]);
  if (!rev.ok) throw new Error(`reviewDispute reverted: ${revertText(rev)}`);
  assertEvent(t, rev, 'DisputeReviewed', { accepted: true });

  const d = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [1n]);
  assert.equal(d.value[2], 2, 'status = UnderReview');
  assert.equal(d.value[3], true, 'frozen = true');

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[2], 2, 'ownership = Disputed'); // OwnershipStatus.Disputed = 2

  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });

  // reviewDispute ซ้ำ (สถานะไม่ใช่ Submitted แล้ว) revert
  await expectRevert(t, h, 'REVIEWER', 'reviewDispute', [1n, true], { name: 'InvalidDispute' });
});

test('T12b — ปฏิเสธ dispute: reviewDispute(accept=false) → Rejected, ไม่ freeze', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T12B' });
  await h.pc.write(h.byLabel.ownerB.address, 'openDispute', [petId, b32('evd')]);

  const rev = await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [1n, false]);
  if (!rev.ok) throw new Error(`reviewDispute(accept=false) reverted: ${revertText(rev)}`);
  assertEvent(t, rev, 'DisputeReviewed', { accepted: false });

  const d = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [1n]);
  assert.equal(d.value[2], 5, 'status = Rejected');
  assert.equal(d.value[3], false, 'ไม่ freeze');
  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[2], 1, 'ownership ยังคง Verified — โอนได้ปกติ'); // Verified = 1
});

test('T14 — โหวตซ้ำ: approveResolution คนเดิมสองครั้ง → ครั้งสอง revert DuplicateApproval', async (t) => {
  const h = await setupPetChain();
  const petId = await seedDisputedPet(h, { chipText: 'CHIP-T14' });

  const prop = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [1n, 0n, b32('reason-1')]); // 0 = RejectClaim
  if (!prop.ok) throw new Error(`proposeResolution reverted: ${revertText(prop)}`);
  const pid = prop.value;
  assertEvent(t, prop, 'ResolutionProposed', { proposalId: pid, outcome: 0 });

  const ok1 = await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);
  if (!ok1.ok) throw new Error(`approveResolution ครั้งแรก reverted: ${revertText(ok1)}`);
  await expectRevert(t, h, 'C1', 'approveResolution', [pid], { name: 'DuplicateApproval' });
});

test('T15 — อนุมัติ 1 คนยังไม่ execute', async (t) => {
  const h = await setupPetChain();
  const petId = await seedDisputedPet(h, { chipText: 'CHIP-T15' });

  const prop = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [1n, 0n, b32('reason-t15')]);
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);

  // dispute ยังคง UnderReview/frozen
  const d = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [1n]);
  assert.equal(d.value[2], 2, 'ยัง UnderReview');
  assert.equal(d.value[3], true, 'ยัง frozen');
  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[0], h.byLabel.ownerA.address, 'holder ยังไม่เปลี่ยน');
  assert.equal(pet.value[2], 2, 'ownership ยัง Disputed');

  // proposal ยังไม่ executed
  const p = await h.pc.read(h.byLabel.stranger.address, 'resolutionProposals', [pid]);
  // struct: [disputeId, outcome, reasonDigest, expiry, approvals, executed]
  assert.equal(p.value[4], 1, 'approvals = 1'); // uint8 → number
  assert.equal(p.value[5], false, 'executed = false');
});

test('T16 — อนุมัติ 2 คนต่างบัญชี → execute ตาม outcome', async (t) => {
  const h = await setupPetChain();
  const petId = await seedDisputedPet(h, { chipText: 'CHIP-T16', claimant: 'stranger' });

  const prop = await h.pc.write(h.byLabel.C2.address, 'proposeResolution', [1n, 0n, b32('reason-t16')]);
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);
  assertNoEvent(t, await h.pc.write(h.byLabel.C3.address, 'approveResolution', [pid]), 'ResolutionProposed');

  const d = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [1n]);
  assert.equal(d.value[2], 3, 'status = Resolved');
  assert.equal(d.value[3], false, 'unfrozen');
  const p = await h.pc.read(h.byLabel.stranger.address, 'resolutionProposals', [pid]);
  assert.equal(p.value[5], true, 'executed = true');

  // RejectClaim: ownership คืนค่าก่อน dispute (Verified เพราะ seed เต็ม), holder คงเดิม
  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[0], h.byLabel.ownerA.address, 'holder คงเดิม');
  assert.equal(pet.value[2], 1, 'ownership กลับ Verified');

  // หลัง resolve แล้ว proposeResolution ซ้ำกับ dispute เดิม revert (ไม่ใช่ UnderReview แล้ว)
  await expectRevert(t, h, 'C1', 'proposeResolution', [1n, 1n, b32('x')], { name: 'InvalidDispute' });
});

test('T17 — ChangeHolder: holder = claimant, cardVersion +1, คำขอโอนค้างถูกยกเลิก', async (t) => {
  const h = await setupPetChain();
  const petId = await seedDisputedPet(h, { chipText: 'CHIP-T17', claimant: 'ownerB', pendingTransferTo: 'stranger' });

  const tr0 = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr0.value[2], 1, 'มีคำขอโอน Pending ค้างก่อน resolution');

  const prop = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [1n, 1n, b32('reason-t17')]); // 1 = ChangeHolder
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);
  const done = await h.pc.write(h.byLabel.C2.address, 'approveResolution', [pid]);
  assertEvent(t, done, 'DisputeResolved', { outcome: 1 });

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[0], h.byLabel.ownerB.address, 'holder = claimant (ownerB)');
  assert.equal(pet.value[5], 2n, 'cardVersion +1');
  assert.equal(pet.value[2], 1, 'ownership = Verified');

  const tr = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr.value[2], 3, 'คำขอโอนค้าง = Cancelled');
});

test('T18 — MarkUnresolved: dispute = Unresolved, ownership คง Disputed — โอนยังไม่ได้', async (t) => {
  const h = await setupPetChain();
  const petId = await seedDisputedPet(h, { chipText: 'CHIP-T18' });

  const prop = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [1n, 2n, b32('reason-t18')]); // 2 = MarkUnresolved
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);
  const done = await h.pc.write(h.byLabel.C3.address, 'approveResolution', [pid]);
  assertEvent(t, done, 'DisputeResolved', { outcome: 2 });

  const d = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [1n]);
  assert.equal(d.value[2], 4, 'status = Unresolved');
  assert.equal(d.value[3], false, 'frozen ปลดแล้ว');

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[0], h.byLabel.ownerA.address, 'holder ไม่เปลี่ยน (ห้ามเดาเจ้าของ)');
  assert.equal(pet.value[2], 2, 'ownership คง Disputed');

  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });
});

test('T19 — propose โดยไม่ใช่กรรมการ: revert NotCommittee', async (t) => {
  const h = await setupPetChain();
  const petId = await seedDisputedPet(h, { chipText: 'CHIP-T19' });

  await expectRevert(t, h, 'ownerA', 'proposeResolution', [1n, 0n, b32('x')], { name: 'NotCommittee' });
  await expectRevert(t, h, 'VET', 'proposeResolution', [1n, 0n, b32('x')], { name: 'NotCommittee' });
  await expectRevert(t, h, 'ownerA', 'proposeGovernanceChange', [0n, 0n, h.byLabel.newMember.address, 0n, b32('x')], {
    name: 'NotCommittee',
  });

  // dispute ที่ไม่มีตัวตน / reason ว่าง (กรรมการเรียก)
  await expectRevert(t, h, 'C1', 'proposeResolution', [99n, 0n, b32('x')], { name: 'DisputeNotFound' });
  await expectRevert(t, h, 'C1', 'proposeResolution', [1n, 0n, b32('')], { name: 'InvalidDispute' });
});

test('EDGE-E1 (พบเอง) — dispute ซ้อน 2 เรื่อง: resolve เรื่องแรกด้วย RejectClaim ต้องยังห้ามโอนเพราะเรื่องสอง frozen อยู่', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-E1' });

  // d1 โดย ownerB
  await h.pc.write(h.byLabel.ownerB.address, 'openDispute', [petId, b32('evd-1')]);
  await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [1n, true]); // prevOwnership = Verified
  // d2 โดย stranger (ขณะ pet ถูก Disputed อยู่)
  await h.pc.write(h.byLabel.stranger.address, 'openDispute', [petId, b32('evd-2')]);
  await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [2n, true]); // prevOwnership = Disputed

  // resolve d1 = RejectClaim → ownership ถูกคืนเป็น Verified ทั้งที่ d2 ยัง UnderReview
  const prop = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [1n, 0n, b32('reason-e1')]);
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);
  const done = await h.pc.write(h.byLabel.C2.address, 'approveResolution', [pid]);

  const d2 = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [2n]);
  assert.equal(d2.value[2], 2, 'd2 ยัง UnderReview');
  assert.equal(d2.value[3], true, 'd2 ยัง frozen');

  // ตาม Invariant §9 (ห้ามโอนเมื่อมีเหตุระงับ) คำขอโอนต้อง revert — ownership ไม่ควรถูกปลดขณะ d2 ค้าง
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });
});

test('EDGE-E1b — dispute ซ้อน 2 เรื่อง: resolve เรื่องแรกด้วย ChangeHolder ยังคง lock ขณะเรื่องสอง frozen (จบด้วย stuck-Disputed ตาม decision)', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-E1B' });

  // d1 โดย ownerB, d2 โดย stranger — รับเรื่องทั้งคู่ (ownership → Disputed)
  await h.pc.write(h.byLabel.ownerB.address, 'openDispute', [petId, b32('evd-1b')]);
  await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [1n, true]); // prevOwnership(d1) = Verified
  await h.pc.write(h.byLabel.stranger.address, 'openDispute', [petId, b32('evd-2b')]);
  await h.pc.write(h.byLabel.REVIEWER.address, 'reviewDispute', [2n, true]); // prevOwnership(d2) = Disputed

  // resolve d1 = ChangeHolder → holder เปลี่ยนตามคำตัดสิน
  const prop = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [1n, 1n, b32('reason-e1b')]);
  if (!prop.ok) throw new Error(`proposeResolution reverted: ${revertText(prop)}`);
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveResolution', [pid]);
  await h.pc.write(h.byLabel.C2.address, 'approveResolution', [pid]);

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[0], h.byLabel.ownerB.address, 'holder เปลี่ยนตามคำตัดสิน (claimant ของ d1)');
  assert.equal(pet.value[2], 2, 'ownership ยัง = Disputed ขณะ d2 ยัง UnderReview');

  // ขณะ d2 frozen ค้าง การโอนต้องยัง revert
  await expectRevert(t, h, 'ownerB', 'requestTransfer', [petId, h.byLabel.stranger.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });

  // resolve d2 = RejectClaim
  const prop2 = await h.pc.write(h.byLabel.C1.address, 'proposeResolution', [2n, 0n, b32('reason-e1b2')]);
  if (!prop2.ok) throw new Error(`proposeResolution(d2) reverted: ${revertText(prop2)}`);
  const pid2 = prop2.value;
  await h.pc.write(h.byLabel.C2.address, 'approveResolution', [pid2]);
  await h.pc.write(h.byLabel.C3.address, 'approveResolution', [pid2]);

  const pet2 = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  // ⚠️ stuck-Disputed (ข้อจำกัดที่ทีมบันทึก decision ไว้ — ไม่ถือเป็น bug ตอนนี้):
  // prevOwnership ของ d2 ถูกจดขณะ d1 ยัง UnderReview (ค่า = Disputed) RejectClaim จึงคืนค่า Disputed
  // ทะเบียนจะค้าง Disputed แม้ทุก dispute ถูก resolve แล้ว — ต้องปลดด้วยกระบวนการอื่นต่อไป
  assert.equal(pet2.value[2], 2, 'stuck-Disputed: ownership ค้าง Disputed (ข้อจำกัดตาม decision ของทีม)');
  assert.equal(pet2.value[0], h.byLabel.ownerB.address, 'holder คงตามคำตัดสิน ChangeHolder ของ d1');

  const d2 = await h.pc.read(h.byLabel.stranger.address, 'getDispute', [2n]);
  assert.equal(d2.value[2], 3, 'd2 สถานะ Resolved แล้ว');
  assert.equal(d2.value[3], false, 'd2 ไม่ frozen แล้ว');
});
