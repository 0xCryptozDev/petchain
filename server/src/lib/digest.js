/**
 * Digest helpers — bytes32 (0x…) สำหรับใช้บน contract (Project.md §5, §9)
 * หลักการ: digest ของชุดหลักฐานที่จัดรูปแบบแน่นอน (canonical) + nonce สุ่ม
 */
const crypto = require('crypto');

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function sha256Bytes32(data) {
  return '0x' + sha256Hex(data);
}

function randomNonce(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

/** Canonical JSON — sort key แบบ recursive เพื่อให้ digest คำนวณซ้ำได้เสมอ */
function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',') + '}';
  }
  return JSON.stringify(value);
}

/** digest ของหลักฐานชิ้นเดียว: nonce + sha256(ไฟล์) ผูกกันแบบ canonical */
function evidenceDigestOf(nonce, fileSha256Hex) {
  return sha256Bytes32(`petchain-evidence-v1\nnonce:${nonce}\nsha256:${fileSha256Hex}\n`);
}

/**
 * digest รวมของชุดหลักฐานทั้งหมดของคำขอ (ใช้ก่อนยิง verifyAnimal/verifyOwnership/openDispute)
 * nonce ควรเป็นค่า stable ต่อคำขอ (เช่น id ของ verification row) เพื่อให้ retry ได้ผลเดิม
 */
function bundleDigestOf(items, nonce = '') {
  // items: [{ id, digest }] — เรียงตาม id เพื่อ deterministic
  const sorted = [...items].sort((a, b) => (a.id < b.id ? -1 : 1));
  return sha256Bytes32(
    'petchain-evidence-bundle-v1\n' +
      sorted.map((it) => `${it.id}:${it.digest}`).join('\n') +
      '\nnonce:' + nonce + '\n'
  );
}

/** digest ของ profile สัตว์ (สำหรับ registerPet(profileDigest) บน contract) */
function profileDigestOf(profile, nonce) {
  return sha256Bytes32(
    `petchain-profile-v1\n${canonicalJson(profile)}\nnonce:${nonce}\n`
  );
}

function isBytes32(value) {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value);
}

module.exports = {
  sha256Hex,
  sha256Bytes32,
  randomNonce,
  canonicalJson,
  evidenceDigestOf,
  bundleDigestOf,
  profileDigestOf,
  isBytes32,
};
