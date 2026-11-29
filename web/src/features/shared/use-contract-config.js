/**
 * Hook อ่านค่า Contract Address ปัจจุบัน — หน้าที่เปิดค้างไว้จะ update ทันที
 * เมื่อผู้ใช้ตั้งค่าใน /settings หรือแก้จาก tab อื่น (ผ่าน subscribe ของ contract-config)
 */
import { useEffect, useState } from 'react';
import { getContractAddress, subscribe } from './contract-config';

export function useContractConfig() {
  const [config, setConfig] = useState(getContractAddress);
  useEffect(() => subscribe(() => setConfig(getContractAddress())), []);
  return config;
}
