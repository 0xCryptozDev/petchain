/**
 * บริการตรวจบัตรสาธารณะ — อ่านสถานะจาก Contract ผ่าน public RPC
 * ไม่ต้องมี MetaMask, ไม่มี session, แสดงข้อมูลขั้นต่ำเท่านั้น
 * (Project.md §7.2: QR คัดลอกได้ ≠ ตัวสัตว์ตรงทะเบียน; §17.4: อ่านจาก RPC ตรง)
 */
import { Contract, JsonRpcProvider } from 'ethers';
import { DEFAULT_SEPOLIA_RPC, SEPOLIA_CHAIN_ID } from '../shared/wallet';
import { getContractAddress } from '../shared/contract-config';
import { cardStatusInfo, enumName } from '../shared/registry-format';

// ABI ขั้นต่ำสำหรับผู้ไม่มีสิทธิ์ใด ๆ (Project.md §9: getPet/getCardStatus เป็น Public)
const PUBLIC_ABI = [
  'function getPet(uint256) view returns (address holder,uint8 identity,uint8 ownership,uint8 registration,uint8 lost,uint64 cardVersion)',
  'function getCardStatus(uint256) view returns (uint8 status,uint64 version)',
];

export function createPublicService({
  rpcUrl = import.meta.env.VITE_RPC_URL || DEFAULT_SEPOLIA_RPC,
  address: addressOverride,
} = {}) {
  // address มาจากผู้ใช้ตั้งใน /settings ก่อน แล้ว fallback เป็นค่า env ตอน build (contract-config)
  const resolved = addressOverride
    ? { address: addressOverride, source: 'override' }
    : getContractAddress();
  if (!resolved.address)
    throw new Error(
      'ยังไม่ได้ตั้งค่า Contract Address — กรุณาไปที่หน้า "ตั้งค่าระบบ" (/settings) แล้ววาง address จากการ deploy',
    );
  if (!/^0x[0-9a-fA-F]{40}$/.test(resolved.address))
    throw new Error('Contract Address ไม่ถูกต้อง กรุณาตรวจค่าที่ตั้งในหน้า "ตั้งค่าระบบ" (/settings)');
  const provider = new JsonRpcProvider(rpcUrl, SEPOLIA_CHAIN_ID, { staticNetwork: true });
  const contract = new Contract(resolved.address, PUBLIC_ABI, provider);

  /**
   * อ่านสถานะขั้นต่ำของทะเบียน — ไม่มีข้อมูลส่วนตัว ไม่เผย wallet เจ้าของ
   * petId เป็น string แท้ (กัน precision), คืน null เมื่อไม่มีทะเบียนนี้
   */
  async function fetchStatus(petId) {
    if (!/^[1-9]\d*$/.test(String(petId))) throw new Error('รหัสทะเบียนไม่ถูกต้อง');
    let card;
    try {
      card = await contract.getCardStatus(petId);
    } catch (err) {
      // revert ที่นี่ปกติคือ requirePet — แต่ RPC อื่นอาจ revert ด้วยเหตุผลแปลก
      // จึงใช้ข้อความเป็นกลาง ไม่สรุปแทนผู้ใช้ว่าทะเบียนไม่มีจริง
      if (/revert/i.test(err?.shortMessage || err?.message || ''))
        return { unknown: true, petId: String(petId) };
      throw new Error('เชื่อมต่อเครือข่ายไม่ได้ กรุณาลองใหม่');
    }
    const cardInfo = cardStatusInfo(card.status);
    const base = {
      petId: String(petId),
      card: { status: cardInfo.key, label: cardInfo.label, tone: cardInfo.tone, version: Number(card.version) },
    };
    // บัตรที่ยังไม่ออกไม่จำเป็นต้องอ่านรายละเอียดเพิ่ม — ลดข้อมูลที่เปิดเผย
    if (cardInfo.key === 'NoCard') return base;
    const pet = await contract.getPet(petId);
    return {
      ...base,
      registration: enumName('registration', pet.registration),
      lost: enumName('lost', pet.lost),
      identity: enumName('identity', pet.identity),
    };
  }

  return { fetchStatus };
}
