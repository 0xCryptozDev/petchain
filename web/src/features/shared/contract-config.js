/**
 * ที่อยู่ Contract ฉบับกลางของ web — ผู้ใช้วาง address จากการ deploy เองผ่านหน้า /settings
 * (โจทย์: "Contract Address ให้เอามาใส่ในหน้าเว็บเอง ไม่เอามาเก็บในโค้ด")
 * ลำดับความสำคัญ: localStorage (ผู้ใช้ตั้งในเว็บนี้) → import.meta.env.VITE_CONTRACT_ADDRESS (ค่าเริ่มต้น build) → ยังไม่ตั้ง
 * ฟังก์ชัน pure (validate) แยกไว้ให้ node --test ยืนยันได้;
 * การแตะ localStorage/window ครอบ guard ทุกจุดเพื่อไม่ throw ใน Node และ browser ที่ปิด storage
 */
import { getAddress, isAddress } from 'ethers';

export const CONTRACT_ADDRESS_STORAGE_KEY = 'petchain.contractAddress';
const CHANGE_EVENT = 'petchain:contract-address-changed';

/**
 * ตรวจ + แปลงเป็นรูป checksummed (EIP-55) — pure
 * คืน { ok: true, address } เมื่อผ่าน หรือ { ok: false, message } ข้อความไทยสำหรับหน้า /settings
 */
export function validateContractAddress(value) {
  const input = String(value ?? '').trim();
  if (!input)
    return {
      ok: false,
      message: 'กรุณาวาง Contract Address ก่อน (ค่าที่ได้จากการ deploy ใน Remix IDE หรือ script deploy)',
    };
  if (!/^0x[0-9a-fA-F]{40}$/.test(input))
    return {
      ok: false,
      message: 'รูปแบบที่อยู่ไม่ถูกต้อง — ต้องขึ้นต้นด้วย 0x ตามด้วยตัวเลขหรือ a-f/A-F อีก 40 ตัว',
    };
  if (/^0x0{40}$/.test(input))
    return {
      ok: false,
      message: 'นี่คือ zero address (0x0000…0000) ซึ่งไม่ใช่ Contract จริง กรุณาคัดลอก address จากการ deploy อีกครั้ง',
    };
  try {
    // getAddress โยน error เมื่อตัวอักษรพิมพ์ใหญ่-เล็กไม่ตรง checksum — จับเป็นข้อความไทยแทน
    return { ok: true, address: getAddress(input) };
  } catch {
    return {
      ok: false,
      message: 'ที่อยู่ไม่ตรงกับ checksum (EIP-55) กรุณาคัดลอก address ใหม่ทั้งก้อน อย่าพิมพ์เอง',
    };
  }
}

/** อ่านค่า env เฉพาะจุดเดียว — node --test ไม่มี import.meta.env จึงคืน '' แทน */
function readEnvAddress() {
  const env = import.meta.env || {};
  return typeof env.VITE_CONTRACT_ADDRESS === 'string' ? env.VITE_CONTRACT_ADDRESS : '';
}

// ใช้เฉพาะเทสต์ (ดู __setEnvAddressForTests) — null = ใช้ค่า import.meta.env จริง
let envAddressOverride = null;

function safeStorage() {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    // browser ที่ปิด cookies/storage อาจโยนตอนเข้าถึง localStorage — ถือว่าไม่มีที่เก็บ
    return null;
  }
}

/**
 * ค่าปัจจุบัน + แหล่งที่มา — source: 'user' | 'env' | 'none' (address เป็น null เมื่อ none)
 * ค่าใน storage ที่เสีย (แก้มือหรือ key จากเวอร์ชันเก่า) ไม่ crash — ถือว่าไม่ได้ตั้งและไป fallback ถัดไป
 */
export function getContractAddress() {
  const stored = safeStorage()?.getItem(CONTRACT_ADDRESS_STORAGE_KEY) || '';
  const fromStorage = stored ? validateContractAddress(stored) : null;
  if (fromStorage?.ok) return { address: fromStorage.address, source: 'user' };
  const env = envAddressOverride ?? readEnvAddress();
  const fromEnv = env ? validateContractAddress(env) : null;
  if (fromEnv?.ok) return { address: fromEnv.address, source: 'env' };
  return { address: null, source: 'none' };
}

/** บันทึก address ที่ผู้ใช้วาง (เก็บเป็น checksummed) — โยน Error ข้อความไทยเมื่อค่าไม่ผ่าน */
export function setContractAddress(value) {
  const check = validateContractAddress(value);
  if (!check.ok) throw new Error(check.message);
  safeStorage()?.setItem(CONTRACT_ADDRESS_STORAGE_KEY, check.address);
  notifyChange();
  return check.address;
}

/** ล้างค่าที่ผู้ใช้ตั้ง — ระบบกลับไปใช้ env ตามลำดับความสำคัญ */
export function clearContractAddress() {
  safeStorage()?.removeItem(CONTRACT_ADDRESS_STORAGE_KEY);
  notifyChange();
}

const listeners = new Set();

function notifyChange() {
  // ใน browser ส่งผ่าน window event ช่องเดียว — listener ที่ subscribe ไว้รับทางนี้
  // ส่วน tab อื่น เบราว์เซอร์ยิง storage event ให้เองตาม key
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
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
 * ติดตามการเปลี่ยนค่า (เรียก listener ทุกครั้งที่ set/clear หรือ tab อื่นแก้ค่า)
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
      if (event?.key === CONTRACT_ADDRESS_STORAGE_KEY || event?.key === null) onChanged();
    };
    window.addEventListener(CHANGE_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** เฉพาะ node --test — import.meta.env แทนค่าตรง ๆ ไม่ได้ จึงเปิดช่องจำลองค่า env */
export function __setEnvAddressForTests(value) {
  envAddressOverride = value === undefined ? null : value;
}
