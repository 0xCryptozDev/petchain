/**
 * Private evidence storage (ต้นแบบ: local protected storage — Project.md §8)
 * เก็บไฟล์นอก route สาธารณะ access ผ่าน GET /evidence/:id ที่ authorize ทุกครั้ง
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AppError } = require('./errors');

const MAX_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

function ensureStorageDir(storageDir) {
  fs.mkdirSync(storageDir, { recursive: true });
}

function assertEvidenceFile({ fileBase64, mimeType }) {
  if (!fileBase64 || typeof fileBase64 !== 'string') {
    throw new AppError(422, 'invalid_evidence', 'fileBase64 is required');
  }
  if (!ALLOWED_MIME[mimeType]) {
    throw new AppError(422, 'invalid_evidence', `mimeType must be one of: ${Object.keys(ALLOWED_MIME).join(', ')}`);
  }
  let bytes;
  try {
    bytes = Buffer.from(fileBase64, 'base64');
  } catch {
    throw new AppError(422, 'invalid_evidence', 'fileBase64 is not valid base64');
  }
  if (bytes.length === 0) throw new AppError(422, 'invalid_evidence', 'file is empty');
  if (bytes.length > MAX_BYTES) throw new AppError(413, 'payload_too_large', 'file exceeds 10MB');
  return bytes;
}

function saveEvidence(storageDir, bytes, mimeType) {
  ensureStorageDir(storageDir);
  const ext = ALLOWED_MIME[mimeType];
  if (!ext) throw new AppError(422, 'invalid_evidence', 'unsupported mimeType');
  const key = `${Date.now().toString(36)}${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(storageDir, key), bytes);
  return key;
}

function readEvidence(storageDir, storageKey) {
  // storageKey มาจาก DB เท่านั้น — กัน path traversal ด้วยการจำกัดรูปแบบ (ชื่อ+นามสกุล)
  if (!/^[a-z0-9]+\.(pdf|png|jpg)$/.test(storageKey)) throw new AppError(500, 'bad_storage_key', 'invalid storage key');
  const full = path.join(storageDir, storageKey);
  if (!fs.existsSync(full)) throw new AppError(404, 'evidence_missing', 'evidence file not found on disk');
  return fs.readFileSync(full);
}

function mimeForType(storageKey) {
  const ext = path.extname(storageKey || '').replace('.', '');
  const entry = Object.entries(ALLOWED_MIME).find(([, e]) => e === ext);
  return entry ? entry[0] : 'application/octet-stream';
}

module.exports = { MAX_BYTES, ALLOWED_MIME, ensureStorageDir, assertEvidenceFile, saveEvidence, readEvidence, mimeForType };
