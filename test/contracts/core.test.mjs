// core.test.mjs — T01 ลงทะเบียน, T02 กันชิปซ้ำ, T03/T04 ออกบัตร, T13 สิทธิ์ AccessControl, T24 constructor
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPetChain, seedFullyVerifiedPet, expectRevert, assertEvent, b32, revertText } from './harness/setup.mjs';
import { keccak256, toHex, encodeDeployData } from 'viem';

const VET_ROLE = keccak256(toHex('VET_ROLE'));
const REVIEWER_ROLE = keccak256(toHex('REVIEWER_ROLE'));

test('T01 — ลงทะเบียน: event PetRegistered, สถานะ Pending, cardVersion 0', async (t) => {
  const h = await setupPetChain();
  const res = await h.pc.write(h.byLabel.ownerA.address, 'registerPet', [b32('profile-dog-1')]);
  if (!res.ok) throw new Error(`registerPet reverted: ${revertText(res)}`);
  assert.equal(res.value, 1n); // petId เริ่มที่ 1
  assertEvent(t, res, 'PetRegistered', { petId: 1n, holder: h.byLabel.ownerA.address, profileDigest: b32('profile-dog-1') });

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [1n]);
  const [holder, identity, ownership, registration, lost, cardVersion] = pet.value;
  assert.equal(holder, h.byLabel.ownerA.address, 'holder ต้องเป็น ownerA');
  assert.equal(identity, 0, 'identity = Unverified');
  assert.equal(ownership, 0, 'ownership = Pending');
  assert.equal(registration, 0, 'registration = Pending');
  assert.equal(lost, 0, 'lost = Normal');
  assert.equal(cardVersion, 0n, 'cardVersion = 0');

  const status = await h.pc.read(h.byLabel.stranger.address, 'getCardStatus', [1n]);
  assert.equal(status.value[0], 3, 'getCardStatus ยังไม่มีบัตร = 3');
  assert.equal(status.value[1], 0n, 'version 0');
});

test('T02 — กันชิปซ้ำ: verifyAnimal token เดิมกับ pet ที่สอง revert ChipTokenAlreadyBound', async (t) => {
  const h = await setupPetChain();
  const token = b32('CHIP-001');

  const petA = await h.pc.write(h.byLabel.ownerA.address, 'registerPet', [b32('profile-a')]);
  const okA = await h.pc.write(h.byLabel.VET.address, 'verifyAnimal', [petA.value, token, b32('evd-a')]);
  if (!okA.ok) throw new Error(`verifyAnimal ครั้งแรกต้องสำเร็จ: ${revertText(okA)}`);
  assertEvent(t, okA, 'AnimalVerified', { petId: petA.value });

  const petB = await h.pc.write(h.byLabel.ownerB.address, 'registerPet', [b32('profile-b')]);
  await expectRevert(t, h, 'VET', 'verifyAnimal', [petB.value, token, b32('evd-b')], {
    name: 'ChipTokenAlreadyBound',
    args: [token, petA.value],
  });

  // token ใหม่ (ไม่ซ้ำ) ต้องยังใช้ได้
  const okB = await h.pc.write(h.byLabel.VET.address, 'verifyAnimal', [petB.value, b32('CHIP-002'), b32('evd-b')]);
  if (!okB.ok) throw new Error(`verifyAnimal token ใหม่ต้องสำเร็จ: ${revertText(okB)}`);

  // token 0 ห้ามใช้
  await expectRevert(t, h, 'VET', 'verifyAnimal', [petB.value, b32(''), b32('x')], { name: 'InvalidStatus' });
});

test('T03 — ออกบัตรก่อนรับรองครบ: issueCard หลัง verifyAnimal แต่ยังไม่ verifyOwnership revert InvalidStatus', async (t) => {
  const h = await setupPetChain();
  const reg = await h.pc.write(h.byLabel.ownerA.address, 'registerPet', [b32('profile-t3')]);
  const id = reg.value;
  await h.pc.write(h.byLabel.VET.address, 'verifyAnimal', [id, b32('CHIP-T3'), b32('evd')]);

  // identity = Verified แล้ว แต่ ownership ยัง Pending → ห้ามออกบัตร
  await expectRevert(t, h, 'REVIEWER', 'issueCard', [id], { name: 'InvalidStatus' });
  const card = await h.pc.read(h.byLabel.stranger.address, 'getCardStatus', [id]);
  assert.notEqual(card.value[0], 0n, 'บัตรต้องยังไม่ Valid');

  // ก่อน verifyAnimal เลย (สองอย่างยังไม่ครบ) ก็ต้อง revert เช่นกัน
  const reg2 = await h.pc.write(h.byLabel.ownerB.address, 'registerPet', [b32('profile-t3b')]);
  await expectRevert(t, h, 'REVIEWER', 'issueCard', [reg2.value], { name: 'InvalidStatus' });
});

test('T04 — ออกบัตรถูกต้อง: verifyOwnership → issueCard → Active + getCardStatus (0,1)', async (t) => {
  const h = await setupPetChain();
  const reg = await h.pc.write(h.byLabel.ownerA.address, 'registerPet', [b32('profile-t4')]);
  const id = reg.value;
  await h.pc.write(h.byLabel.VET.address, 'verifyAnimal', [id, b32('CHIP-T4'), b32('evd')]);
  const own = await h.pc.write(h.byLabel.REVIEWER.address, 'verifyOwnership', [id, b32('own-t4')]);
  if (!own.ok) throw new Error(`verifyOwnership reverted: ${revertText(own)}`);
  assertEvent(t, own, 'OwnershipVerified', { petId: id });

  const issue = await h.pc.write(h.byLabel.REVIEWER.address, 'issueCard', [id]);
  if (!issue.ok) throw new Error(`issueCard reverted: ${revertText(issue)}`);
  assertEvent(t, issue, 'CardIssued', { petId: id, version: 1n });

  const pet = await h.pc.read(h.byLabel.stranger.address, 'getPet', [id]);
  assert.equal(pet.value[3], 1, 'registration = Active'); // RegistrationStatus.Active = 1
  const card = await h.pc.read(h.byLabel.stranger.address, 'getCardStatus', [id]);
  assert.equal(card.value[0], 0, 'getCardStatus = Valid (0)');
  assert.equal(card.value[1], 1n, 'version 1');
});

test('T13 — ผู้ไม่มีสิทธิ์: บัญชีธรรมดาเรียก verifyAnimal/issueCard/reviewDispute revert AccessControl', async (t) => {
  const h = await setupPetChain();
  const petId = await seedFullyVerifiedPet(h, { chipText: 'CHIP-T13' });

  await expectRevert(t, h, 'stranger', 'verifyAnimal', [petId, b32('X'), b32('e')], {
    name: 'AccessControlUnauthorizedAccount',
  });
  await expectRevert(t, h, 'stranger', 'issueCard', [petId], { name: 'AccessControlUnauthorizedAccount' });

  // dispute สำหรับ reviewDispute
  await h.pc.write(h.byLabel.ownerB.address, 'openDispute', [petId, b32('evd-t13')]);
  await expectRevert(t, h, 'stranger', 'reviewDispute', [1n, true], { name: 'AccessControlUnauthorizedAccount' });

  // vet เรียก reviewDispute ก็ต้องไม่ผ่าน (role ไม่ตรง — ต้อง REVIEWER_ROLE)
  await expectRevert(t, h, 'VET', 'reviewDispute', [1n, true], {
    name: 'AccessControlUnauthorizedAccount',
    args: [h.byLabel.VET.address, REVIEWER_ROLE],
  });

  // admin เรียก grantVet ต้องได้เฉพาะ deployer (มี ADMIN_ROLE)
  const grant = await h.pc.write(h.byLabel.deployer.address, 'grantVet', [h.byLabel.newMember.address]);
  assertEvent(t, grant, 'RoleChanged', { account: h.byLabel.newMember.address, granted: true });
  await expectRevert(t, h, 'REVIEWER', 'grantVet', [h.byLabel.stranger.address], {
    name: 'AccessControlUnauthorizedAccount',
  });
});

test('T24 — constructor: committee ซ้ำ หรือมี zero address ต้อง deploy revert', async (t) => {
  const h = await setupPetChain(); // ใช้ chain เปล่า ไม่เอา contract ที่ deploy แล้ว
  const { abi, bytecode } = await import('./harness/compile.mjs').then((m) => m.compilePetChain());
  const { C1, C2, C3 } = h.byLabel;

  const tryDeploy = async (committee) => {
    const data = encodeDeployData({ abi, bytecode, args: [committee] });
    return h.chain.deploy(h.byLabel.deployer.address, data);
  };

  await assert.rejects(
    tryDeploy([C1.address, C1.address, C3.address]),
    /committee has duplicates/,
    'committee ซ้ำต้อง revert',
  );
  await assert.rejects(
    tryDeploy([C1.address, '0x0000000000000000000000000000000000000000', C3.address]),
    /committee has zero address/,
    'committee zero address ต้อง revert',
  );
});
