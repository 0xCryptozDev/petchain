/**
 * แยกวิเคราะห์ token จาก QR — pure, node --test ได้
 * QR ชี้ URL ของระบบพร้อม Pet ID และรุ่นบัตร (Project.md §7.2):
 *   https://<host>/verify?pet=1&v=2
 * รับได้ทั้ง query string, URL เต็ม และรหัสแบบ PC-0001 ที่กรอกเอง
 */

const MAX_INPUT_LENGTH = 512;

function normalizeId(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  // รับทั้ง "1" และ "PC-0001"
  const digits = /^PC-?(\d+)$/i.exec(trimmed)?.[1] ?? trimmed;
  if (!/^\d+$/.test(digits)) return null;
  const canonical = digits.replace(/^0+(?=\d)/, '');
  // petId เริ่มที่ 1 — ปฏิเสธ 0 และชุดเลขศูนย์ทั้งหมด
  if (canonical.length > 15 || !/^[1-9]/.test(canonical)) return null;
  return canonical;
}

function normalizeVersion(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const digits = String(value).trim();
  if (!/^\d{1,15}$/.test(digits)) return undefined; // มีค่าแต่ผิดรูปแบบ
  return digits;
}

/**
 * แยก token จาก input ใด ๆ ที่ผู้ใช้กรอกหรือส่งมาจาก QR
 * คืน { ok:true, petId, cardVersion|null } หรือ { ok:false, reason }
 */
export function parseVerifyToken(raw) {
  if (typeof raw !== 'string' || !raw.trim())
    return { ok: false, reason: 'กรุณากรอกรหัสหรือเปิดลิงก์จาก QR' };
  const input = raw.trim();
  if (input.length > MAX_INPUT_LENGTH)
    return { ok: false, reason: 'รหัสที่ได้รับยาวผิดปกติ ไม่ใช่รหัสของระบบ' };

  let query = '';
  if (/^https?:\/\//i.test(input)) {
    try {
      query = new URL(input).search;
    } catch {
      return { ok: false, reason: 'ลิงก์ไม่ถูกต้อง' };
    }
    if (!query) return { ok: false, reason: 'ลิงก์นี้ไม่มีรหัสทะเบียนสำหรับตรวจสอบ' };
  } else if (input.includes('?')) {
    query = input.slice(input.indexOf('?'));
  } else if (/^[a-zA-Z]+=/.test(input)) {
    // รองรับ query string เปล่าที่ตัด path ทิ้ง เช่น "pet=1&v=2"
    query = `?${input}`;
  }

  if (query) {
    const params = new URLSearchParams(query);
    const petId = normalizeId(params.get('pet') ?? params.get('id') ?? params.get('petId') ?? '');
    if (!petId) return { ok: false, reason: 'รหัสทะเบียนในลิงก์ไม่ถูกต้อง' };
    const cardVersion = normalizeVersion(params.get('v') ?? params.get('version') ?? '');
    if (cardVersion === undefined)
      return { ok: false, reason: 'รุ่นบัตรในลิงก์ไม่ถูกต้อง' };
    return { ok: true, petId, cardVersion };
  }

  const petId = normalizeId(input);
  if (!petId) return { ok: false, reason: 'รูปแบบรหัสไม่ถูกต้อง ตัวอย่างที่ถูกต้อง: PC-0001 หรือลิงก์จาก QR' };
  return { ok: true, petId, cardVersion: null };
}

/** สร้างลิงก์ /verify ที่ใช้ใน QR ของบัตร (ใช้ตอนออกบัตร/แสดงบัตรดิจิทัล) */
export function buildVerifyUrl(origin, petId, cardVersion) {
  const id = normalizeId(String(petId));
  if (!id) throw new Error('รหัสทะเบียนไม่ถูกต้อง');
  const version = cardVersion === null || cardVersion === undefined ? '' : Number(cardVersion);
  if (!Number.isInteger(version) || version < 0)
    throw new Error('รุ่นบัตรไม่ถูกต้อง');
  const params = new URLSearchParams({ pet: id });
  if (cardVersion !== null && cardVersion !== undefined) params.set('v', String(version));
  return `${String(origin).replace(/\/$/, '')}/verify?${params.toString()}`;
}
