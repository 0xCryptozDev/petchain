/**
 * Shared wallet adapter (ethers v6) — ใช้ร่วมทุก feature (owner/public/vet/admin)
 * เจ้าของไฟล์: นรวัฒน์ (Team.md §7) — หลักการ Project.md §17.3:
 * - ตรวจ chain เป็น Sepolia ทุกครั้งก่อน sign/send
 * - รองรับ account/chain change, user rejection (4001), ไม่มี network (4902), ไม่มี gas
 * ฟังก์ชันสุทธิ (pure) แยกไว้ให้ node --test ยืนยันได้: mapWalletError, describeTxStatus
 */
import { BrowserProvider, Contract } from 'ethers';

export const SEPOLIA_CHAIN_ID = 11155111;
export const SEPOLIA_CHAIN_ID_HEX = '0xaa36a7';
// RPC สาธารณะสำหรับเพิ่มเครือข่ายใน wallet หรืออ่านแบบ read-only
// แทนค่าด้วย VITE_RPC_URL จาก deployment manifest ได้ — ห้ามใส่ secret key
export const DEFAULT_SEPOLIA_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';

const SEPOLIA_PARAMS = {
  chainId: SEPOLIA_CHAIN_ID_HEX,
  chainName: 'Sepolia',
  nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: [DEFAULT_SEPOLIA_RPC],
};

/** เชื่อม wallet แล้วคืน BrowserProvider ที่อยู่บน Sepolia เท่านั้น */
export async function connect() {
  if (!window.ethereum) throw new Error('ไม่พบ MetaMask กรุณาติดตั้งก่อนเชื่อมต่อ');
  await window.ethereum.request({ method: 'eth_requestAccounts' });
  await switchToSepolia();
  const provider = new BrowserProvider(window.ethereum);
  const network = await provider.getNetwork();
  // เทียบ BigInt ให้ตรงชนิดข้อมูล (network.chainId เป็น bigint เสมอ)
  if (network.chainId !== BigInt(SEPOLIA_CHAIN_ID))
    throw new Error('กรุณาเปลี่ยนเครือข่ายเป็น Sepolia แล้วลองใหม่');
  return provider;
}

/** สลับไป Sepolia ถ้า wallet ยังไม่มีเครือข่ายนี้จะเสนอเพิ่มด้วย RPC สาธารณะ */
export async function switchToSepolia() {
  if (!window.ethereum) throw new Error('ไม่พบ MetaMask กรุณาติดตั้งก่อนเชื่อมต่อ');
  const current = await window.ethereum.request({ method: 'eth_chainId' });
  if (BigInt(current) === BigInt(SEPOLIA_CHAIN_ID)) return;
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
    });
  } catch (err) {
    // บาง wallet ครอบ 4902 (unrecognized chain) ไว้ใน -32603 (internal error) — ลองเพิ่ม chain ตาม
    if (err.code === 4902 || err.code === -32603) {
      try {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [SEPOLIA_PARAMS],
        });
      } catch (addErr) {
        if (addErr.code === 4001 || addErr.code === 'ACTION_REJECTED')
          throw new Error('คุณปฏิเสธการเพิ่มเครือข่าย Sepolia');
        throw new Error('เพิ่มเครือข่าย Sepolia ไม่สำเร็จ กรุณาเพิ่มด้วยตนเอง');
      }
    } else if (err.code === 4001 || err.code === 'ACTION_REJECTED') {
      throw new Error('คุณปฏิเสธการเปลี่ยนเครือข่าย');
    } else {
      throw err;
    }
  }
}

/** เปิดฟัง event ของ wallet — คืนฟังก์ชันยกเลิก (ใช้ใน useEffect cleanup) */
export function watchWallet(onChange) {
  if (!window.ethereum?.on) return () => {};
  const handler = () => onChange();
  window.ethereum.on('accountsChanged', handler);
  window.ethereum.on('chainChanged', handler);
  return () => {
    window.ethereum.removeListener('accountsChanged', handler);
    window.ethereum.removeListener('chainChanged', handler);
  };
}

export function getContract(address, abi, provider) {
  if (!address) throw new Error('CONTRACT_ADDRESS not set — รอ deployment manifest จาก jarukit');
  return new Contract(address, abi, provider);
}

export function etherscanTxUrl(txHash) {
  return `https://sepolia.etherscan.io/tx/${txHash}`;
}

export function etherscanAddressUrl(address) {
  return `https://sepolia.etherscan.io/address/${address}`;
}

/**
 * จำแนก error จาก wallet/contract เป็นชนิดที่ UI แสดงข้อความได้เหมาะสม
 * pure — ไม่แตะ window, node --test ได้
 */
export function mapWalletError(error) {
  const code = error?.code;
  if (code === 4001 || code === 'ACTION_REJECTED')
    return { kind: 'rejected', message: 'คุณปฏิเสธรายการนี้ ข้อมูลในแบบฟอร์มยังอยู่ สามารถลองใหม่ได้' };
  if (code === -32002)
    return { kind: 'pending-request', message: 'มีรายการรอคุณยืนยันใน Wallet อยู่แล้ว กรุณาตรวจสอบ Wallet' };
  if (code === 'INSUFFICIENT_FUNDS' || /insufficient funds/i.test(error?.message || ''))
    return { kind: 'insufficient-funds', message: 'ETH ในบัญชีไม่พอสำหรับค่า gas กรุณาเติม Test ETH จาก faucet' };
  if (code === 'UNCONFIGURED_CHAIN' || /wrong network|chain/i.test(error?.shortMessage || ''))
    return { kind: 'network', message: 'เครือข่ายไม่ใช่ Sepolia กรุณาเปลี่ยนเครือข่ายแล้วลองใหม่' };
  return { kind: 'unknown', message: error?.shortMessage || error?.message || 'ดำเนินการไม่ได้ กรุณาลองใหม่' };
}

/** ลำดับสถานะธุรกรรมที่ UI แสดง (Project.md §17.4) — 2 confirmations เป็นเกณฑ์ UI */
export const TX_STATUS_LABELS = {
  'Awaiting signature': 'รอคุณลงนามใน Wallet',
  Submitted: 'ส่งธุรกรรมแล้ว',
  Confirming: 'กำลังรอ 2 confirmations',
  Confirmed: 'ยืนยันธุรกรรมแล้ว (2 confirmations)',
  Replaced: 'ธุรกรรมถูกแทนที่ กำลังตรวจรายการใหม่',
  Failed: 'ดำเนินการไม่สำเร็จ',
  Rejected: 'คุณปฏิเสธธุรกรรม',
};

/** สถานะสุดท้ายที่หยุดแสดง spinner ได้ (pure) */
export function isFinalTxStatus(status) {
  return ['Confirmed', 'Failed', 'Rejected'].includes(status);
}
