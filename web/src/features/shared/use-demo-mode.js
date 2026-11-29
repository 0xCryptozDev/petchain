/**
 * Hook อ่านสถานะโหมดสาธิตปัจจุบัน — หน้าที่เปิดค้างไว้จะ update ทันที
 * เมื่อเข้า/ออกโหมดสาธิตจากหน้าแรก แถบ banner หรือ tab อื่น (ผ่าน subscribe ของ demo-mode)
 */
import { useEffect, useState } from 'react';
import { isDemo, subscribe } from './demo-mode';

export function useDemoMode() {
  const [demo, setDemo] = useState(isDemo);
  useEffect(() => subscribe(() => setDemo(isDemo())), []);
  return demo;
}
