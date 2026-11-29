/**
 * โหมดสาธิต (Demo Mode) แบบทั้งเว็บ — flag กลางของ web
 * (โจทย์: ผู้ใช้กดลองใช้ได้โดยไม่ต้อง deploy contract หรือเชื่อม wallet จริง)
 * ลำดับความสำคัญ: ?demo=1 / ?demo=0 ใน query ยังใช้ได้เหมือนเดิม (backward-compat กับ /owner?demo=1 ของ owner
 * และ ?demo=1 ของ admin ที่ทำงานอิสระจาก flag กลาง) โดย sync เป็นค่าใน localStorage ตอนเปิดแอป (main.jsx)
 * ฟังก์ชัน pure (parseDemoQuery) แยกไว้ให้ node --test ยืนยันได้;
 * การแตะ localStorage/window ครอบ guard ทุกจุดเพื่อไม่ throw ใน Node และ browser ที่ปิด storage
 * ขอบเขตสำคัญ: โมดูลนี้เก็บ "สถานะ" เท่านั้น ไม่สร้างข้อมูลจำลองของธุรกรรมจริง —
 * ทุกข้อมูลจำลองยังคงติดป้าย "โหมดสาธิต" ใน UI ของหน้าที่แสดงเสมอ
 */
export const DEMO_STORAGE_KEY = 'petchain.demo';
export const DEMO_QUERY_PARAM = 'demo';
const DEMO_CHANGE_EVENT = 'petchain:demo-mode-changed';

/** แปลงค่า query param เป็นสถานะ demo — pure: '1' → true, '0' → false, อื่น ๆ → null (ไม่ระบุ) */
export function parseDemoQuery(value) {
  const raw = String(value ?? '').trim();
  if (raw === '1') return true;
  if (raw === '0') return false;
  return null;
}

function safeStorage() {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    // browser ที่ปิด cookies/storage อาจโยนตอนเข้าถึง localStorage — ถือว่าไม่มีที่เก็บ
    return null;
  }
}

/** โหมดสาธิตเปิดอยู่หรือไม่ — อ่านจาก localStorage (query sync เป็น storage ที่ main.jsx แล้ว) */
export function isDemo() {
  return safeStorage()?.getItem(DEMO_STORAGE_KEY) === '1';
}

/** เข้าสู่โหมดสาธิต — persist ใน storage แล้วแจ้งผู้ติดตาม (banner/หน้าต่าง ๆ update ทันที) */
export function enterDemo() {
  try {
    safeStorage()?.setItem(DEMO_STORAGE_KEY, '1');
  } catch {
    // storage เต็ม/โหมด private ที่เขียนไม่ได้ — flag อยู่ได้เฉพาะ session นี้ ไม่ให้พังหน้า
  }
  notifyChange();
}

/** ออกจากโหมดสาธิต */
export function exitDemo() {
  try {
    safeStorage()?.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // อ่าน/เขียน storage ไม่ได้ — ยังต้อง notify ให้ UI ออกจากโหมดสาธิตใน session นี้
  }
  notifyChange();
}

/**
 * sync จาก query ตอนเปิดแอป (เรียกจาก main.jsx ก่อน render ครั้งแรก):
 * ?demo=1 → เข้า demo, ?demo=0 → ออก, ไม่มี/ค่าอื่น → คงสถานะเดิม
 * คืนผล parseDemoQuery ให้เทสต์/ผู้เรียกตรวจได้
 */
export function applyDemoQuery(search) {
  const parsed = parseDemoQuery(new URLSearchParams(search || '').get(DEMO_QUERY_PARAM));
  if (parsed === true) enterDemo();
  else if (parsed === false) exitDemo();
  return parsed;
}

/**
 * เหมือน applyDemoQuery แต่ข้าม path ของ admin — /admin มีระบบ demo ของตัวเอง
 * (in-memory + ?demo=1 ของตัวเอง) ถ้า sync เป็น flag กลางด้วย การเปิด /admin?demo=1
 * จะเผลอเปิดโหมดสาธิตทั้งเว็บทั้งที่ผู้ใช้ไม่ได้เลือก (cryptoz-review ข้อ 2)
 * เรียกจาก main.jsx ด้วย location.pathname + location.search
 */
export function applyDemoQueryForPath(pathname, search) {
  if (String(pathname || '').startsWith('/admin')) return null;
  return applyDemoQuery(search);
}

const listeners = new Set();

function notifyChange() {
  // ใน browser ส่งผ่าน window event ช่องเดียว — listener ที่ subscribe ไว้รับทางนี้
  // ส่วน tab อื่น เบราว์เซอร์ยิง storage event ให้เองตาม key
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent(DEMO_CHANGE_EVENT));
    return;
  }
  // Node (node --test) ไม่มี window — ยิงตรงให้ listener ในโมดูลเดียวกัน
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // listener ตัวใดพังไม่ให้กระทบตัวอื่น
    }
  }
}

/**
 * ติดตามการเปลี่ยนสถานะโหมดสาธิต (เรียก listener ทุกครั้งที่ enter/exit หรือ tab อื่นแก้ค่า)
 * คืนฟังก์ชันยกเลิก — ใช้เป็น cleanup ใน useEffect
 */
export function subscribe(listener) {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onChanged = () => {
      try {
        listener();
      } catch {
        // listener ตัวใดพังไม่ให้กระทบตัวอื่น
      }
    };
    const onStorage = (event) => {
      if (event?.key === DEMO_STORAGE_KEY || event?.key === null) onChanged();
    };
    window.addEventListener(DEMO_CHANGE_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DEMO_CHANGE_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}
