/**
 * Chip HMAC + encryption (Project.md §5, §10)
 * - เลขชิปไม่เก็บดิบ → AES-256-GCM ด้วย key ที่ derive จาก CHIP_HMAC_KEY
 * - chipToken = HMAC-SHA256 แบบ deterministic (key คงที่) เพื่อให้ contract ตรวจซ้ำได้
 *   และ unique constraint กันชิปซ้ำ/คัดลอก (Project.md §13)
 * - การเปลี่ยน key ต้องมี migration plan (token เดิมผูกกับทะเบียนบน chain แล้ว)
 */
const crypto = require('crypto');
const { AppError } = require('./errors');

function normalizeChipNumber(raw) {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_.]/g, '');
  return s;
}

function assertChipNumber(raw) {
  const chip = normalizeChipNumber(raw);
  // ISO 11784 15-digit หรือ alphanumeric 8-32 ตัว (ต้นแบบรองรับทั้งสองรูปแบบ)
  if (!/^[A-Z0-9]{8,32}$/.test(chip)) {
    throw new AppError(422, 'invalid_microchip', 'microchip number must be 8-32 alphanumeric characters');
  }
  return chip;
}

function hmacBytes(configKey, label, data) {
  return crypto.createHmac('sha256', Buffer.from(configKey, 'utf8')).update(`${label}:${data}`).digest();
}

/** bytes32 hex (0x…) — deterministic ต่อ chip number + key */
function chipTokenFor(configKey, chipNumber) {
  const chip = normalizeChipNumber(chipNumber);
  return '0x' + hmacBytes(configKey, 'chip-token-v1', chip).toString('hex');
}

/** AES-256-GCM — base64(iv | tag | ciphertext) */
function encryptChip(configKey, chipNumber) {
  const key = hmacBytes(configKey, 'chip-encrypt-v1', '');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(String(chipNumber), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}

function decryptChip(configKey, encryptedChip) {
  const key = hmacBytes(configKey, 'chip-encrypt-v1', '');
  const raw = Buffer.from(encryptedChip, 'base64');
  if (raw.length < 12 + 16 + 1) throw new AppError(500, 'chip_decrypt_failed', 'stored chip data malformed');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

/**
 * เทียบว่าเลขชิปที่ vet อ่านได้ตรงกับที่ผูกไว้หรือไม่ — เทียบผ่าน HMAC ไม่ต้องถอดรหัส
 */
function chipMatches(configKey, chipNumber, microchip) {
  return chipTokenFor(configKey, chipNumber) === microchip.chipToken;
}

module.exports = { normalizeChipNumber, assertChipNumber, chipTokenFor, encryptChip, decryptChip, chipMatches };
