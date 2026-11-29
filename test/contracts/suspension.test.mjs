// suspension.test.mjs — T23: ระงับทะเบียน (suspend/unsuspend)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPetChain, seedFullyVerifiedPet, expectRevert, assertEvent, b32, revertText } from './harness/setup.mjs';

const HOUR = 3600n;

test('T23 — ระงับทะเบียน: getCardStatus = (1, v); โอน revert; คำขอค้าง Cancelled; ปลดระงับกลับ Active', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T23' });

  // คำขอโอนค้างก่อนระงับ
  await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR]);

  const susp = await h.pc.write(h.byLabel.REVIEWER.address, 'suspendRegistration', [petId, true, 'ตรวจพบข้อสงสัย']);
  if (!susp.ok) throw new Error(`suspendRegistration reverted: ${revertText(susp)}`);
  assertEvent(t, susp, 'RegistrationSuspended', { suspended: true, by: h.byLabel.REVIEWER.address });
  assertEvent(t, susp, 'TransferCancelled', {});

  const card = await h.pc.read(h.byLabel.stranger.address, 'getCardStatus', [petId]);
  assert.equal(card.value[0], 1, 'getCardStatus = Suspended (1)');
  assert.equal(card.value[1], 1n, 'version คงเดิม');

  const tr = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr.value[2], 3, 'คำขอค้าง = Cancelled');

  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });
  await expectRevert(t, h, 'ownerB', 'acceptTransfer', [petId], { name: 'InvalidStatus' });

  // ปลดระงับ → Active กลับ โอนได้ตามปกติ
  const unsusp = await h.pc.write(h.byLabel.REVIEWER.address, 'suspendRegistration', [petId, false, 'พิสูจน์แล้ว']);
  if (!unsusp.ok) throw new Error(`unsuspend reverted: ${revertText(unsusp)}`);
  assertEvent(t, unsusp, 'RegistrationSuspended', { suspended: false });

  const card2 = await h.pc.read(h.byLabel.stranger.address, 'getCardStatus', [petId]);
  assert.equal(card2.value[0], 0, 'กลับมา Valid');
  assert.equal(card2.value[1], 1n, 'version คงเดิม');

  await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR]);
  const acc = await h.pc.write(h.byLabel.ownerB.address, 'acceptTransfer', [petId]);
  if (!acc.ok) throw new Error(`โอนหลังปลดระงับต้องสำเร็จ: ${revertText(acc)}`);
});

test('T23b — suspend โดยไม่ใช่ Reviewer ต้อง revert AccessControl; pet ไม่มีตัวตน revert PetNotFound', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T23B' });

  await expectRevert(t, h, 'ownerA', 'suspendRegistration', [petId, true, 'x'], {
    name: 'AccessControlUnauthorizedAccount',
  });
  await expectRevert(t, h, 'VET', 'suspendRegistration', [petId, true, 'x'], {
    name: 'AccessControlUnauthorizedAccount',
  });
  await expectRevert(t, h, 'REVIEWER', 'suspendRegistration', [99n, true, 'x'], { name: 'PetNotFound' });
});
