/**
 * จัดรูปข้อมูลจาก Contract เป็นข้อความที่ UI แสดงได้ — pure, ไม่แตะ window/network
 * ชื่อ enum ต้องตรงลำดับกับ contracts/PetChain.sol (Project.md §6)
 */
export const ENUMS = {
  identity: ['Unverified', 'Verified', 'Uncertain'],
  ownership: ['Pending', 'Verified', 'Disputed', 'Rejected'],
  registration: ['Pending', 'Active', 'Suspended', 'Revoked', 'Deceased'],
  lost: ['Normal', 'Missing'],
  transfer: ['None', 'Pending', 'Accepted', 'Cancelled', 'Expired'],
  dispute: ['None', 'Submitted', 'UnderReview', 'Resolved', 'Unresolved', 'Rejected'],
};

/** คืนชื่อสถานะจากค่าที่ contract ให้ (ตัวเลข/bigint) — นอกช่วงเป็น "ไม่ทราบค่า" */
export function enumName(domain, value) {
  const values = ENUMS[domain];
  if (!values) throw new Error(`ไม่รู้จักมิติสถานะ: ${domain}`);
  const index = Number(value);
  return Number.isInteger(index) && index >= 0 && index < values.length
    ? values[index]
    : 'Unknown';
}

export const STATUS_LABELS = {
  Unverified: 'ยังไม่ยืนยันตัวสัตว์',
  Verified: 'รับรองแล้ว',
  Uncertain: 'ยืนยันไม่ชัด',
  Pending: 'รอดำเนินการ',
  Disputed: 'มีข้อพิพาท',
  Rejected: 'ถูกปฏิเสธ',
  Active: 'ใช้งานปกติ',
  Suspended: 'ถูกระงับ',
  Revoked: 'ถูกเพิกถอน',
  Deceased: 'เสียชีวิต',
  Normal: 'ปกติ',
  Missing: 'สัตว์หาย',
  None: 'ไม่มีรายการ',
  Accepted: 'โอนแล้ว',
  Cancelled: 'ยกเลิกแล้ว',
  Expired: 'หมดอายุ',
  Submitted: 'รอคัดกรอง',
  UnderReview: 'อยู่ระหว่างพิจารณา',
  Resolved: 'ตัดสินแล้ว',
  Unresolved: 'หลักฐานไม่พอ',
};

export const STATUS_TONES = {
  Verified: 'positive',
  Active: 'positive',
  Accepted: 'positive',
  Resolved: 'positive',
  Pending: 'pending',
  Submitted: 'pending',
  UnderReview: 'pending',
  Suspended: 'negative',
  Revoked: 'negative',
  Deceased: 'negative',
  Missing: 'negative',
  Disputed: 'negative',
  Rejected: 'negative',
};

/** สถานะบัตรสำหรับ public QR ตาม getCardStatus (PetChain.sol §Public read) */
export const CARD_STATUS = [
  { key: 'Valid', label: 'บัตรใช้งานได้', tone: 'positive' },
  { key: 'Suspended', label: 'บัตรถูกระงับ', tone: 'negative' },
  { key: 'Revoked', label: 'บัตรถูกเพิกถอน', tone: 'negative' },
  { key: 'NoCard', label: 'ยังไม่ออกบัตร', tone: 'neutral' },
];

/** แปลงผล getCardStatus(petId) → รายการบัตร (status 0–3) */
export function cardStatusInfo(status) {
  const index = Number(status);
  return (
    CARD_STATUS[index] || { key: 'Unknown', label: 'ไม่ทราบสถานะบัตร', tone: 'neutral' }
  );
}

/** เลขทะเบียนที่แสดงผล PC-0001 (tabular figures) */
export function pcId(petId) {
  const id = Number(petId);
  if (!Number.isInteger(id) || id < 1) throw new Error('รหัสทะเบียนไม่ถูกต้อง');
  return `PC-${String(id).padStart(4, '0')}`;
}

export function shortAddress(address) {
  return typeof address === 'string' && address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : String(address || '');
}

/**
 * ตรวจว่าโอนทะเบียนได้หรือไม่ตาม Project.md §6:
 * ห้ามโอนเมื่อ Missing, Suspended, Disputed, Revoked หรือ Deceased
 * state = { ownership, registration, lost } เป็นชื่อสถานะ
 */
export function canTransfer(state) {
  const blocked = new Set(['Disputed', 'Suspended', 'Revoked', 'Deceased']);
  return !blocked.has(state?.ownership) && !blocked.has(state?.registration) && state?.lost !== 'Missing';
}

/** เหตุผลที่โอนไม่ได้ (คืน "" เมื่อโอนได้) */
export function transferBlockReason(state) {
  if (canTransfer(state)) return '';
  if (state?.lost === 'Missing') return 'สัตว์อยู่ในสถานะสัตว์หาย ห้ามโอน';
  if (state?.ownership === 'Disputed') return 'ทะเบียนมีข้อพิพาท ห้ามโอน';
  if (state?.registration === 'Suspended') return 'ทะเบียนถูกระงับ ห้ามโอน';
  if (state?.registration === 'Revoked') return 'การรับรองถูกเพิกถอน ห้ามโอน';
  if (state?.registration === 'Deceased') return 'ทะเบียนระบุว่าเสียชีวิต ห้ามโอน';
  return 'สถานะทะเบียนไม่อนุญาตให้โอน';
}

/**
 * ข้อมูลวันหมดอายุของคำขอโอน — expiry เป็นวินาที (uint64 จาก contract)
 * nowSeconds ส่งเพิ่มได้เพื่อทดสอบ; ไม่ส่งใช้เวลาปัจจุบัน
 */
export function transferExpiry(expirySeconds, nowSeconds = Math.floor(Date.now() / 1000)) {
  const expiry = Number(expirySeconds);
  if (!Number.isFinite(expiry) || expiry <= 0)
    return { expired: false, label: 'ไม่กำหนดวันหมดอายุ' };
  const expired = expiry <= nowSeconds;
  return {
    expired,
    label: `${expired ? 'หมดอายุแล้ว' : 'หมดอายุ'} ${new Date(expiry * 1000).toLocaleString('th-TH')}`,
  };
}
