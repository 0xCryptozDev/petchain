/**
 * Deploy logic ฝั่ง /deploy — pure, ไม่แตะ window/network — node --test ยืนยันได้
 * หลักการ:
 * - artifact.json ถูก compile ล่วงหน้าด้วย scripts/build-artifact.mjs (solc-js จาก source เดียวกับ
 *   test/contracts/harness) — ห้าม compile ใน browser, ห้ามฝัง private key ทุกกรณี
 * - constructor ของ PetChain รับ `address[3] _committee` (ไม่ใช่ no-args) — ต้อง encode args
 *   ต่อท้าย bytecode ก่อน eth_sendTransaction
 * - state machine: idle → connecting → ready → validate-committee → waiting-sign → pending
 *   → confirmed / failed ทุกการเปลี่ยนสถานะในหน้า /deploy ต้องผ่าน canDeployTransition
 */
import { Interface, getCreateAddress, getAddress, isAddress, parseEther, formatEther, ZeroAddress } from 'ethers';

/**
 * ETH ขั้นต่ำ (floor) ที่เปิดปุ่ม deploy — cryptoz-review ยกจาก 0.001 เพราะ gas จริงของ
 * deployment คือ 22,823,974 units (0.001 ETH พอเมื่อ gas ≤ 0.044 gwei ซึ่งแทบไม่มีทาง)
 * เกณฑ์จริงที่หน้าใช้ = floor กับค่าประมาณการจาก RPC (estimateRequiredWei) อันที่สูงกว่า
 */
export const MIN_DEPLOY_ETH = 0.05;
export const MIN_DEPLOY_WEI = parseEther(String(MIN_DEPLOY_ETH)); // bigint

/** buffer ทับ estimate เผื่อ gas price ขยับก่อนส่ง (+20% ปัดขึ้น) */
export const GAS_BUFFER_PERCENT = 120n;

/**
 * ค่า gas ที่ต้องมี = gasUnits × maxFeePerGas × buffer (wei, ปัดขึ้น)
 * คืน null เมื่อ input ใช้ไม่ได้ (RPC ไม่ให้ตัวเลข) — pure, node --test ได้
 */
export function estimateRequiredWei(gasUnits, maxFeePerGasWei, bufferPercent = GAS_BUFFER_PERCENT) {
  let gas, fee, buffer;
  try {
    gas = BigInt(gasUnits);
    fee = BigInt(maxFeePerGasWei);
    buffer = BigInt(bufferPercent);
  } catch {
    return null;
  }
  if (gas <= 0n || fee <= 0n || buffer <= 0n) return null;
  return (gas * fee * buffer + 99n) / 100n; // ปัดขึ้นเป็น wei
}

// ---------- State machine ----------

export const DEPLOY_STATES = [
  'idle',
  'connecting',
  'ready',
  'validate-committee',
  'waiting-sign',
  'pending',
  'confirmed',
  'failed',
];

/**
 * idle                ยังไม่เชื่อม wallet
 * connecting          กำลัง eth_requestAccounts / switch Sepolia / อ่าน balance
 * ready               เงื่อนไข wallet ครบ รอตรวจคณะกรรมการ
 * validate-committee  กำลังตรวจกรรมการ 3 ที่อยู่ (format/ซ้ำ/ครบ) ก่อนเปิด Wallet
 * waiting-sign        ส่ง request แล้วรอผู้ใช้ลงนามใน MetaMask
 * pending             ได้ tx hash แล้ว รอ receipt
 * confirmed           มี receipt และ contract address จริงเท่านั้น
 * failed              error (reject / revert / receipt.status != 1)
 */
export const DEPLOY_TRANSITIONS = {
  idle: ['connecting'],
  connecting: ['ready', 'failed', 'idle'],
  ready: ['validate-committee', 'connecting', 'idle'],
  'validate-committee': ['waiting-sign', 'ready', 'failed'],
  'waiting-sign': ['pending', 'ready', 'failed'],
  pending: ['confirmed', 'failed'],
  confirmed: ['ready', 'idle'], // deploy อีกครั้ง = สร้าง contract ใหม่ ต้องเดินผ่าน ready เสมอ
  failed: ['ready', 'connecting', 'idle'],
};

/** ตรวจว่าเปลี่ยนสถานะได้ตามตารางหรือไม่ — หน้า /deploy ห้าม set state ข้ามทาง */
export function canDeployTransition(from, to) {
  if (from === to) return true; // set ค่าเดิมซ้ำไม่ถือว่าข้ามทาง
  return DEPLOY_TRANSITIONS[from]?.includes(to) ?? false;
}

// ---------- Artifact ----------

/** ฟังก์ชันใน ABI ที่หน้าเว็บทั้งระบบใช้จริง — artifact ต้องมีครบถึงถือว่า compile ถูก contract */
export const REQUIRED_ABI_ENTRIES = ['registerPet', 'getPet', 'getCommittee', 'petCount'];

/**
 * ตรวจความสมบูรณ์ของ artifact ที่ import มา (abi + bytecode)
 * @returns {{ok: boolean, errors: string[], bytecodeBytes: number, constructorInputs: Array|null}}
 */
export function validateArtifact(artifact) {
  const errors = [];
  const bytecode = artifact?.bytecode;
  if (typeof bytecode !== 'string' || !/^0x[0-9a-fA-F]*$/.test(bytecode))
    errors.push('bytecode ไม่ใช่ hex ที่ขึ้นต้นด้วย 0x');
  else if (bytecode.length % 2 !== 0) errors.push('bytecode มีความยาวเลขคี่ (hex ไม่สมบูรณ์)');
  else if (bytecode.length <= 2) errors.push('bytecode ว่างเปล่า');

  const abi = artifact?.abi;
  if (!Array.isArray(abi) || abi.length === 0) {
    errors.push('abi ไม่ใช่ array หรือว่างเปล่า');
    return { ok: false, errors, bytecodeBytes: 0, constructorInputs: null };
  }
  if (abi.some((entry) => typeof entry?.type !== 'string'))
    errors.push('abi มี entry ที่ไม่มี type');

  const constructorEntry = abi.find((entry) => entry.type === 'constructor');
  let constructorInputs = null;
  if (!constructorEntry) errors.push('abi ไม่มี constructor');
  else {
    constructorInputs = constructorEntry.inputs ?? [];
    const types = constructorInputs.map((input) => input?.type);
    if (JSON.stringify(types) !== JSON.stringify(['address[3]']))
      errors.push(`constructor ไม่ตรงกับ PetChain (คาด address[3] ได้ ${JSON.stringify(types)})`);
  }

  const names = new Set(abi.filter((entry) => entry.name).map((entry) => entry.name));
  for (const required of REQUIRED_ABI_ENTRIES)
    if (!names.has(required)) errors.push(`abi ขาด entry ที่จำเป็น: ${required}`);

  return {
    ok: errors.length === 0,
    errors,
    bytecodeBytes: typeof bytecode === 'string' && /^0x/.test(bytecode) ? (bytecode.length - 2) / 2 : 0,
    constructorInputs,
  };
}

// ---------- Committee (constructor args) ----------

/**
 * ตรวจคณะกรรมการ 3 ที่อยู่ตามเงื่อนไข constructor (format ถูก, ห้ามศูนย์, ห้ามซ้ำ, ครบ 3)
 * checksummed คืน EIP-55 checksum address เสมอเมื่อ format ผ่าน — ใช้แสดงก่อนกด deploy
 * @returns {{ok: boolean, errors: string[], checksummed: string[]}}
 */
export function validateCommittee(values) {
  const list = Array.isArray(values) ? values : [];
  const errors = [];
  const checksummed = [];
  if (list.length !== 3) errors.push('ต้องระบุที่อยู่คณะกรรมการครบ 3 ที่อยู่');
  list.forEach((value, index) => {
    if (typeof value !== 'string' || !isAddress(value)) {
      errors.push(`ที่อยู่คนที่ ${index + 1} ไม่ใช่ address ที่ถูกต้อง`);
      checksummed.push('');
      return;
    }
    const fixed = getAddress(value); // checksum EIP-55 สำหรับแสดงยืนยันก่อนลงนาม
    if (fixed === ZeroAddress)
      errors.push(`ที่อยู่คนที่ ${index + 1} เป็นศูนย์ contract จะ revert ทันที`);
    checksummed.push(fixed);
  });
  const valid = checksummed.filter((v) => v && isAddress(v) && v !== ZeroAddress);
  const unique = new Set(valid.map((v) => v.toLowerCase()));
  if (unique.size !== valid.length)
    errors.push('ที่อยู่คณะกรรมการซ้ำกัน contract จะ revert ("committee has duplicates")');
  return { ok: errors.length === 0, errors, checksummed };
}

/**
 * ประกอบ data ของธุรกรรม deploy = bytecode + encoded constructor args
 * คืน string 0x… พร้อมเหตุผลเมื่อตรวจไม่ผ่าน (throw พร้อมข้อความรวม)
 */
export function buildDeployData(artifact, committee) {
  const artifactCheck = validateArtifact(artifact);
  if (!artifactCheck.ok) throw new Error(`artifact ไม่สมบูรณ์: ${artifactCheck.errors.join(' ')}`);
  const committeeCheck = validateCommittee(committee);
  if (!committeeCheck.ok) throw new Error(`คณะกรรมการไม่ถูกต้อง: ${committeeCheck.errors.join(' ')}`);
  const encoded = new Interface(artifact.abi).encodeDeploy([committeeCheck.checksummed]);
  return artifact.bytecode + encoded.slice(2);
}

// ---------- Receipt → contract address ----------

/**
 * หา contract address จาก receipt ของธุรกรรม create
 * - receipt.contractAddress มาจาก RPC บางเจ้า — ใช้ก่อนถ้ามีจริง
 * - fallback: CREATE = address ที่ derive จาก (from, nonce) — deterministic ตาม yellow paper
 * ไม่มี receipt = throw เสมอ (ห้ามเดา address เมื่อธุรกรรมยังไม่ถูก mined)
 */
export function resolveContractAddress(receipt) {
  if (!receipt || typeof receipt !== 'object') throw new Error('ยังไม่มี receipt — ไม่คำนวณ address');
  if (Number(receipt.status) !== 1) throw new Error('ธุรกรรมล้มเหลว ไม่มี contract address ให้แสดง');
  if (typeof receipt.contractAddress === 'string' && isAddress(receipt.contractAddress))
    return receipt.contractAddress;
  if (typeof receipt.from === 'string' && isAddress(receipt.from) && receipt.nonce !== undefined)
    return getCreateAddress({ from: receipt.from, nonce: receipt.nonce });
  throw new Error('receipt ไม่มีข้อมูลพอสร้าง contract address (from/nonce ขาด)');
}

// ---------- เงื่อนไขก่อนเปิดปุ่ม deploy ----------

/**
 * ตรวจ balance กับเกณฑ์ที่กำหนด — แสดงยอดจริงเสมอ ไม่มีการปลอมผ่าน
 * requiredWei ไม่ส่ง = ใช้ floor (MIN_DEPLOY_WEI); หน้า /deploy ส่งค่าประมาณการจาก RPC
 * @param {bigint|number|string} balanceWei
 * @param {bigint} [requiredWei]
 * @returns {{ok: boolean, label: string}}
 */
export function checkBalance(balanceWei, requiredWei = MIN_DEPLOY_WEI) {
  let wei;
  try {
    wei = BigInt(balanceWei);
  } catch {
    return { ok: false, label: '—' };
  }
  let required;
  try {
    required = BigInt(requiredWei);
  } catch {
    required = MIN_DEPLOY_WEI;
  }
  const label = `${formatEther(wei)} ETH`;
  return { ok: wei >= required, label };
}
