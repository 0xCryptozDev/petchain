/**
 * Hook อ่านสถานะโหมดสาธิตปัจจุบัน — หน้าที่เปิดค้างไว้จะ update ทันที
 * เมื่อเข้า/ออกโหมดสาธิตจากหน้าแรก แถบ banner หรือ tab อื่น (ผ่าน subscribe ของ demo-mode)
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEMO_QUERY_PARAM, exitDemo, isDemo, subscribe } from './demo-mode';

export function useDemoMode() {
  const [demo, setDemo] = useState(isDemo);
  useEffect(() => subscribe(() => setDemo(isDemo())), []);
  return demo;
}

/**
 * คืนฟังก์ชันออกจากโหมดสาธิตพร้อมเก็บกวาด URL — ถ้าหน้าปัจจุบันยังติด ?demo=1
 * (ลิงก์ backward-compat เดิม) ต้อง strip param ออกด้วย ไม่งั้น query ยังชนะ flag
 * ที่เพิ่งลบ และโหมดสาธิตกลับมาทันที ทำให้ปุ่มออกดูเหมือนไม่ทำงาน (cryptoz-review ข้อ 3)
 */
export function useExitDemo() {
  const navigate = useNavigate();
  return () => {
    exitDemo();
    const params = new URLSearchParams(location.search);
    if (!params.has(DEMO_QUERY_PARAM)) return;
    params.delete(DEMO_QUERY_PARAM);
    navigate(
      { pathname: location.pathname, search: params.toString() },
      { replace: true },
    );
  };
}
