// setup.mjs — deploy PetChain บน local EVM + seed สถานะที่ใช้บ่อย
import { encodeDeployData } from 'viem';
import { Chain, Contract, devAccounts } from './chain.mjs';
import { compilePetChain } from './compile.mjs';

export const b32 = (text) => `0x${Buffer.from(text, 'utf8').toString('hex').padEnd(64, '0')}`;
export const EMPTY32 = '0x' + '00'.repeat(32);

/** deploy + grant roles พื้นฐาน (vet, reviewer) */
export async function setupPetChain() {
  const chain = await new Chain().init();
  const accounts = devAccounts();
  const byLabel = Object.fromEntries(accounts.map((a) => [a.label, a]));
  const { abi, bytecode } = compilePetChain();

  const deployData = encodeDeployData({
    abi,
    bytecode,
    args: [[byLabel.C1.address, byLabel.C2.address, byLabel.C3.address]], // solc ABI: address[3] เป็น param เดียว
  });
  const address = await chain.deploy(byLabel.deployer.address, deployData);
  const pc = new Contract(chain, abi, address);

  await pc.write(byLabel.deployer.address, 'grantVet', [byLabel.VET.address]);
  await pc.write(byLabel.deployer.address, 'grantReviewer', [byLabel.REVIEWER.address]);

  return { chain, pc, accounts, byLabel };
}

/** seed ทะเบียน 1 ตัวให้พร้อมใช้: verifyAnimal + verifyOwnership + issueCard → Active, cardVersion 1 */
export async function seedFullyVerifiedPet(h, { holderLabel = 'ownerA', chipText = 'CHIP-A' } = {}) {
  const { pc, byLabel } = h;
  const res = await pc.write(byLabel[holderLabel].address, 'registerPet', [b32(`profile-${chipText}`)]);
  if (!res.ok) throw new Error(`seed registerPet reverted: ${revertText(res)}`);
  const petId = res.value;
  const vetRes = await pc.write(byLabel.VET.address, 'verifyAnimal', [petId, b32(chipText), b32('evd')]);
  if (!vetRes.ok) throw new Error(`seed verifyAnimal reverted: ${revertText(vetRes)}`);
  const ownRes = await pc.write(byLabel.REVIEWER.address, 'verifyOwnership', [petId, b32('own-evidence')]);
  if (!ownRes.ok) throw new Error(`seed verifyOwnership reverted: ${revertText(ownRes)}`);
  const issueRes = await pc.write(byLabel.REVIEWER.address, 'issueCard', [petId]);
  if (!issueRes.ok) throw new Error(`seed issueCard reverted: ${revertText(issueRes)}`);
  return petId;
}

export function revertText(res) {
  const r = res.revert;
  if (!r) return 'unknown';
  if (r.kind === 'require') return `require: ${r.message}`;
  if (r.kind === 'custom') return `${r.name}(${(r.args ?? []).map(String).join(',')})`;
  return r.message ?? r.kind;
}

/** assert ว่า write ต้อง revert — expected เป็น string (substring), RegExp, หรือ { name, args? } */
export async function expectRevert(t, h, fromLabel, functionName, args, expected) {
  const res = await h.pc.write(h.byLabel[fromLabel].address, functionName, args);
  if (res.ok) {
    throw new Error(`expected revert (${typeof expected === 'string' ? expected : expected?.name}) but call succeeded: ${functionName}([${args.map(String).join(', ')}])`);
  }
  const msg = revertText(res);
  if (typeof expected === 'string') {
    if (!msg.includes(expected)) {
      throw new Error(`revert mismatch: expected substring "${expected}", got "${msg}"`);
    }
  } else if (expected instanceof RegExp) {
    if (!expected.test(msg)) throw new Error(`revert mismatch: expected /${expected.source}/, got "${msg}"`);
  } else if (expected && expected.name) {
    if (res.revert.kind !== 'custom' || res.revert.name !== expected.name) {
      throw new Error(`expected custom error ${expected.name}, got "${msg}"`);
    } else if (expected.args) {
      const norm = (v) => String(v).toLowerCase();
      const got = res.revert.args.map(norm);
      const want = expected.args.map(norm);
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        throw new Error(`custom error args mismatch for ${expected.name}: got [${got}], want [${want}]`);
      }
    }
  }
  return res;
}

/** assert ว่า call สำเร็จ + มี event ชื่อนี้ (และ argsMatch ตรงถ้าระบุ) */
export function assertEvent(t, res, eventName, argsMatch = {}) {
  if (!res.ok) {
    throw new Error(`call reverted, cannot assert event ${eventName}: ${revertText(res)}`);
  }
  const found = (res.events ?? []).find(
    (e) =>
      e.eventName === eventName &&
      Object.entries(argsMatch).every(([k, v]) => String(e.args[k]).toLowerCase() === String(v).toLowerCase()),
  );
  if (!found) {
    const names = (res.events ?? []).map((e) => e.eventName).join(', ') || '(none)';
    throw new Error(`event ${eventName} {${Object.entries(argsMatch).map(([k,v]) => `${k}: ${String(v)}`).join(', ')}} not found in logs (got: ${names})`);
  }
}

/** assert ว่าไม่มี event ชื่อนี้ใน call ที่สำเร็จ */
export function assertNoEvent(t, res, eventName) {
  if (!res.ok) {
    throw new Error(`call reverted, cannot assert absence of ${eventName}: ${revertText(res)}`);
  }
  if ((res.events ?? []).some((e) => e.eventName === eventName)) {
    throw new Error(`event ${eventName} unexpectedly emitted`);
  }
}
