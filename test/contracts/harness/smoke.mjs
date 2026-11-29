// smoke.mjs — ทดสอบว่า harness API ใช้ได้จริง (ไม่ใช่เทสต์ T01-T24)
import { setupPetChain, seedFullyVerifiedPet, revertText, b32 } from './setup.mjs';

const h = await setupPetChain();
const { pc, byLabel } = h;
console.log('deployed at', pc.address);

const reg = await pc.write(byLabel.ownerA.address, 'registerPet', [b32('profile-1')]);
console.log('registerPet ok=', reg.ok, 'petId=', reg.value, 'events=', reg.events.map((e) => e.eventName));

const petId = await seedFullyVerifiedPet(h);
const pet = await pc.read(byLabel.stranger.address, 'getPet', [petId]);
console.log('getPet:', pet.value);
const card = await pc.read(byLabel.stranger.address, 'getCardStatus', [petId]);
console.log('getCardStatus:', card.value);

// revert + custom error decode
const bad = await pc.write(byLabel.VET.address, 'verifyAnimal', [petId, b32('CHIP-A'), b32('evd')]);
console.log('re-verify revert:', bad.ok, revertText(bad));

// require-string revert
const r2 = await pc.write(byLabel.ownerB.address, 'requestTransfer', [petId, byLabel.stranger.address, 2000000000n]);
console.log('non-holder request revert:', revertText(r2));

// committee read
const cm = await pc.read(byLabel.stranger.address, 'getCommittee', []);
console.log('committee:', cm.value);

// time travel + expiry revert
await pc.write(byLabel.ownerA.address, 'requestTransfer', [petId, byLabel.ownerB.address, h.chain.ts + 10n]);
h.chain.advanceTime(20);
const acc = await pc.write(byLabel.ownerB.address, 'acceptTransfer', [petId]);
console.log('expired accept revert:', revertText(acc));

// AccessControl revert
const r3 = await pc.write(byLabel.stranger.address, 'issueCard', [petId]);
console.log('stranger issueCard revert:', revertText(r3));
