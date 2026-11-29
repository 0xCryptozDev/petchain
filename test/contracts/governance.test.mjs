// governance.test.mjs — T20–T22: governance 2-in-3, เปลี่ยน committee, เพิกถอนผลรับรอง
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPetChain, seedFullyVerifiedPet, expectRevert, assertEvent, b32, revertText } from './harness/setup.mjs';

const ZERO = '0x0000000000000000000000000000000000000000';
const REPLACE_SEAT = 0n; // GovAction.ReplaceCommitteeSeat
const REVOKE_VERIFY = 1n; // GovAction.RevokeAnimalVerification

test('T20 — Admin เดี่ยวเปลี่ยน committee: deployer เรียก approve/propose ตรงต้อง revert NotCommittee', async (t) => {
  const h = await setupPetChain();

  // deployer มี ADMIN_ROLE แต่ไม่ใช่กรรมการ — เสนอโดยตรงต้องไม่ผ่าน
  await expectRevert(
    t, h, 'deployer', 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, h.byLabel.newMember.address, 2n, b32('params-t20')],
    { name: 'NotCommittee' },
  );
  // approve โดยตรง (proposal ไม่มีอยู่ก็ตาม) — onlyCommittee ต้อง revert ก่อน
  await expectRevert(t, h, 'deployer', 'approveGovernanceChange', [b32('nonexistent')], { name: 'NotCommittee' });
  await expectRevert(t, h, 'REVIEWER', 'approveGovernanceChange', [b32('nonexistent')], { name: 'NotCommittee' });

  // proposal ไม่มีอยู่จริงเมื่อกรรมการเรียก → ProposalNotFound
  await expectRevert(t, h, 'C1', 'approveGovernanceChange', [b32('nonexistent')], { name: 'ProposalNotFound' });
});

test('T21 — เปลี่ยน committee: 2 กรรมการ approve ReplaceCommitteeSeat → CommitteeChanged', async (t) => {
  const h = await setupPetChain();
  const newMember = h.byLabel.newMember.address;

  const prop = await h.pc.write(
    h.byLabel.C1.address, 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, newMember, 2n, b32('params-t21')],
  );
  if (!prop.ok) throw new Error(`proposeGovernanceChange reverted: ${revertText(prop)}`);
  const pid = prop.value;
  assertEvent(t, prop, 'GovernanceProposed', { action: 0 });

  const a1 = await h.pc.write(h.byLabel.C1.address, 'approveGovernanceChange', [pid]);
  assertEvent(t, a1, 'GovernanceProposalApproved', { approver: h.byLabel.C1.address });

  const cm0 = await h.pc.read(h.byLabel.stranger.address, 'getCommittee', []);
  assert.equal(cm0.value[2], h.byLabel.C3.address, 'ก่อน execute ยังไม่เปลี่ยน');

  const a2 = await h.pc.write(h.byLabel.C2.address, 'approveGovernanceChange', [pid]);
  assertEvent(t, a2, 'CommitteeChanged', { seat: 2n, newMember });

  const cm = await h.pc.read(h.byLabel.stranger.address, 'getCommittee', []);
  assert.deepEqual(cm.value, [h.byLabel.C1.address, h.byLabel.C2.address, newMember], 'getCommittee ถูกต้อง');

  // สมาชิกใหม่ใช้สิทธิ์กรรมการได้จริง — เสนอ proposal ใหม่ได้
  const prop2 = await h.pc.write(
    newMember, 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, h.byLabel.C3.address, 2n, b32('params-t21b')],
  );
  if (!prop2.ok) throw new Error('สมาชิกกรรมการคนใหม่ต้อง propose ได้');

  // คนที่ถูกปลด (C3) propose ไม่ได้แล้ว
  await expectRevert(t, h, 'C3', 'proposeGovernanceChange', [REPLACE_SEAT, 0n, h.byLabel.C3.address, 1n, b32('x')], {
    name: 'NotCommittee',
  });
});

test('T21b — พารามิเตอร์ ReplaceCommitteeSeat ไม่ถูกต้องต้อง revert InvalidParams', async (t) => {
  const h = await setupPetChain();

  // seat เกินช่วง
  await expectRevert(
    t, h, 'C1', 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, h.byLabel.newMember.address, 3n, b32('x')],
    { name: 'InvalidParams' },
  );
  // newMember เป็น zero address
  await expectRevert(
    t, h, 'C1', 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, ZERO, 1n, b32('x')],
    { name: 'InvalidParams' },
  );
  // newMember เป็นกรรมการคนปัจจุบัน (ซ้ำ)
  await expectRevert(
    t, h, 'C1', 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, h.byLabel.C2.address, 1n, b32('x')],
    { name: 'InvalidParams' },
  );
  // paramsDigest ว่าง
  await expectRevert(
    t, h, 'C1', 'proposeGovernanceChange',
    [REPLACE_SEAT, 0n, h.byLabel.newMember.address, 1n, b32('')],
    { name: 'InvalidParams' },
  );
});

test('T22 — เพิกถอนผลรับรอง: 2 กรรมการ approve RevokeAnimalVerification → chip หลุด, ผูกใหม่ได้', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T22' });
  const token = b32('CHIP-T22');

  const prop = await h.pc.write(
    h.byLabel.C2.address, 'proposeGovernanceChange',
    [REVOKE_VERIFY, petId, ZERO, 0n, b32('params-t22')],
  );
  if (!prop.ok) throw new Error(`proposeGovernanceChange reverted: ${revertText(prop)}`);
  const pid = prop.value;
  await h.pc.write(h.byLabel.C1.address, 'approveGovernanceChange', [pid]);
  const a2 = await h.pc.write(h.byLabel.C3.address, 'approveGovernanceChange', [pid]);
  assertEvent(t, a2, 'VerificationRevoked', { petId });

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  // getPet ไม่คืน hasChipToken — ใช้ getCardStatus + ผล verifyAnimal ซ้ำพิสูจน์แทน
  assert.equal(pet.value[1], 0, 'identity = Unverified');
  assert.equal(pet.value[3], 2, 'registration = Suspended');

  // chip token เดิมถูกปลด binding → verifyAnimal ด้วย token เดิมสำเร็จ
  const revet = await h.pc.write(h.byLabel.VET.address, 'verifyAnimal', [petId, token, b32('re-verified')]);
  if (!revet.ok) throw new Error(`verifyAnimal token เดิมหลัง revoke ต้องสำเร็จ: ${revertText(revet)}`);

  const card = await h.pc.read(h.byLabel.stranger.address, 'getCardStatus', [petId]);
  assert.equal(card.value[0], 1, 'getCardStatus = Suspended (1)');

  // RevokeAnimalVerification กับ pet ที่ไม่มีตัวตน revert ตอน propose
  await expectRevert(
    t, h, 'C1', 'proposeGovernanceChange',
    [REVOKE_VERIFY, 999n, ZERO, 0n, b32('x')],
    { name: 'PetNotFound' },
  );
});
