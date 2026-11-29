// transfer.test.mjs — T05–T10: การโอนสองฝ่าย + lost & found
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPetChain, seedFullyVerifiedPet, expectRevert, assertEvent, b32, revertText } from './harness/setup.mjs';

const HOUR = 3600n;

test('T05 — โอนโดยไม่ใช่เจ้าของ: revert NotHolder', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T5' });

  await expectRevert(t, h, 'ownerB', 'requestTransfer', [petId, h.byLabel.stranger.address, h.chain.ts + HOUR], {
    name: 'NotHolder',
    args: [petId, h.byLabel.ownerB.address],
  });
  // holder แต่ recipient ไม่ถูกต้อง
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerA.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, '0x0000000000000000000000000000000000000000', h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });
  // pet ที่ไม่มีตัวตน
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [99n, h.byLabel.ownerB.address, h.chain.ts + HOUR], {
    name: 'PetNotFound',
  });
});

test('T06 — โอนสองฝ่ายสำเร็จ: holder เปลี่ยน, cardVersion +1, event TransferAccepted', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T6' });

  const req = await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR]);
  if (!req.ok) throw new Error(`requestTransfer reverted: ${revertText(req)}`);
  assertEvent(t, req, 'TransferRequested', { petId, from: h.byLabel.ownerA.address, to: h.byLabel.ownerB.address });

  // ก่อน accept — คนอื่นอ่าน getTransfer ต้องเห็น Pending
  let tr = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr.value[2], 1, 'status = Pending');
  assert.equal(tr.value[0], h.byLabel.ownerB.address, 'recipient ถูกต้อง');

  const acc = await h.pc.write(h.byLabel.ownerB.address, 'acceptTransfer', [petId]);
  if (!acc.ok) throw new Error(`acceptTransfer reverted: ${revertText(acc)}`);
  assertEvent(t, acc, 'TransferAccepted', {
    petId,
    from: h.byLabel.ownerA.address,
    to: h.byLabel.ownerB.address,
    newVersion: 2n,
  });

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[0], h.byLabel.ownerB.address, 'holder เปลี่ยนเป็น ownerB');
  assert.equal(pet.value[5], 2n, 'cardVersion +1 (บัตรรุ่นเก่า Superseded)');
  tr = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr.value[2], 2, 'status = Accepted');

  // holder เดิม (ownerA) ออกคำสั่งกับทะเบียนนี้ไม่ได้แล้ว
  await expectRevert(t, h, 'ownerA', 'cancelTransfer', [petId], { name: 'NotHolder' });
  await expectRevert(t, h, 'ownerA', 'reportMissing', [petId], { name: 'NotHolder' });
});

test('T07 — คนอื่นมารับโอน: acceptTransfer โดยไม่ใช่ recipient revert', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T7' });
  await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR]);

  await expectRevert(t, h, 'stranger', 'acceptTransfer', [petId], { name: 'InvalidStatus' });
  await expectRevert(t, h, 'ownerA', 'acceptTransfer', [petId], { name: 'InvalidStatus' }); // แม้แต่ holder เองก็รับไม่ได้
});

test('T08 — โอนหมดอายุ: request expiry ในอดีต revert; หมดอายุแล้ว accept revert', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T8' });

  // (a) request ด้วย expiry ในอดีต → revert ที่ request เลย
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts], {
    name: 'InvalidStatus',
  });
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts - 100n], {
    name: 'InvalidStatus',
  });

  // (b) request อายุสั้น รอหมดอายุ แล้ว accept → revert
  await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + 10n]);
  h.chain.advanceTime(20);
  await expectRevert(t, h, 'ownerB', 'acceptTransfer', [petId], { name: 'InvalidStatus' });

  // ข้อสังเกต (ออกแบบโดย contract — comment บรรทัด 259-261): สถานะบน chain ไม่เขียนเป็น Expired
  const tr = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr.value[2], 1, 'สถานะยังคง Pending บน chain (client ตีความ Expired เอง)');
});

test('T09 — แจ้งหายแล้วโอน: request revert "pet missing"; คำขอเดิมถูกยกเลิก', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T9' });

  // มีคำขอโอนค้างก่อน
  await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR]);

  const miss = await h.pc.write(h.byLabel.ownerA.address, 'reportMissing', [petId]);
  if (!miss.ok) throw new Error(`reportMissing reverted: ${revertText(miss)}`);
  assertEvent(t, miss, 'MissingReported', { missing: true });

  // คำขอค้างถูกยกเลิกอัตโนมัติ (Invariant §9)
  assertEvent(t, miss, 'TransferCancelled', {});
  const tr = await h.pc.read(h.byLabel.stranger.address, 'getTransfer', [petId]);
  assert.equal(tr.value[2], 3, 'คำขอเดิม = Cancelled');

  // แจ้งหายซ้ำ revert
  await expectRevert(t, h, 'ownerA', 'reportMissing', [petId], { name: 'InvalidStatus' });
  // ขอโอนระหว่าง Missing revert
  await expectRevert(t, h, 'ownerA', 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR], {
    name: 'InvalidStatus',
  });
  // accept คำขอที่ถูกยกเลิกไม่ได้
  await expectRevert(t, h, 'ownerB', 'acceptTransfer', [petId], { name: 'InvalidStatus' });
});

test('T10 — reportFound โดยคนอื่น: revert "not holder or vet" (Vet ทำได้)', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T10' });
  await h.pc.write(h.byLabel.ownerA.address, 'reportMissing', [petId]);

  await expectRevert(t, h, 'stranger', 'reportFound', [petId], { name: 'InvalidStatus' });
  await expectRevert(t, h, 'ownerB', 'reportFound', [petId], { name: 'InvalidStatus' });

  const found = await h.pc.write(h.byLabel.VET.address, 'reportFound', [petId]);
  if (!found.ok) throw new Error(`reportFound โดย Vet ต้องสำเร็จ: ${revertText(found)}`);
  assertEvent(t, found, 'MissingReported', { missing: false });

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [petId]);
  assert.equal(pet.value[4], 0, 'lost = Normal');

  // reportFound ตอนไม่ Missing revert
  await expectRevert(t, h, 'ownerA', 'reportFound', [petId], { name: 'InvalidStatus' });

  // ownerB รับโอนต่อได้ปกติหลังพบตัว
  await h.pc.write(h.byLabel.ownerA.address, 'requestTransfer', [petId, h.byLabel.ownerB.address, h.chain.ts + HOUR]);
  const acc = await h.pc.write(h.byLabel.ownerB.address, 'acceptTransfer', [petId]);
  if (!acc.ok) throw new Error('transfer หลัง reportFound ต้องสำเร็จ');
});
