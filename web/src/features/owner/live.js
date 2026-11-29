/**
 * Owner live service — อ่านทะเบียนจาก Chain ตรงผ่าน ethers (pattern เดียวกับ features/admin)
 * การเปลี่ยนสถานะทุกครั้งเป็นธุรกรรมที่ผู้ใช้ลงนามใน Wallet เอง
 * API เตรียม digest สำหรับ registerPet/openDispute เท่านั้น — API success ≠ tx success
 * หมายเหตุ: Contract ไม่มีวิธี enum ทะเบียนตามเจ้าของ จึงค้นจาก event ตั้งแต่ deployment block
 */
import { BrowserProvider, isAddress, ZeroAddress } from 'ethers';
import {
  switchToSepolia,
  getContract,
  SEPOLIA_CHAIN_ID,
} from '../shared/wallet';
import { ABI } from './owner-abi';
import { confirmTransaction } from '../admin/transaction';
import { enumName } from '../shared/registry-format';
import { getContractAddress } from '../shared/contract-config';
import { authenticate } from './auth-handshake';

const events = {
  registerPet: 'PetRegistered',
  requestTransfer: 'TransferRequested',
  acceptTransfer: 'TransferAccepted',
  cancelTransfer: 'TransferCancelled',
  reportMissing: 'MissingReported',
  reportFound: 'MissingReported',
  openDispute: 'DisputeOpened',
};
// การดำเนินการเหล่านี้ต้องเป็นผู้ถือทะเบียนเท่านั้น (Contract ตรวจซ้ำอีกชั้น)
const holderOnly = new Set(['requestTransfer', 'cancelTransfer', 'reportMissing', 'reportFound']);

const requireId = (value) => {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value))
    throw new Error('รหัสทะเบียนไม่ถูกต้อง');
  return value;
};
const requireDigest = (value) => {
  if (!/^0x[0-9a-fA-F]{64}$/.test(value) || /^0x0{64}$/.test(value))
    throw new Error('ข้อมูลรับรองจาก API ไม่ครบ กรุณาติดต่อผู้ดูแล');
  return value;
};
const requireRecipient = (value) => {
  if (!isAddress(value) || value === ZeroAddress)
    throw new Error('Wallet ผู้รับโอนไม่ถูกต้อง');
  return value;
};

export function createLiveService({
  apiUrl = import.meta.env.VITE_API_URL || '',
  address: addressOverride,
} = {}) {
  let current = null;
  let pendingAccount = null; // ระหว่าง SIWE handshake ยังไม่มี session — เทียบกับบัญชีที่กำลังเชื่อมแทน
  // address อ่านตอน connect (ไม่ใช่ตอนสร้าง service) เพื่อให้ค่าที่ผู้ใช้เพิ่งตั้งใน /settings ใช้ได้ทันที
  // โดยไม่ต้องรีโหลดหน้า — ลำดับเดียวกับ contract-config: override → localStorage → env
  let address = addressOverride || getContractAddress().address || '';
  let provider;
  let contract;
  let revision = 0;
  let csrfToken;
  const fromBlock = Number(import.meta.env.VITE_DEPLOYMENT_BLOCK || 0) || 0;

  async function request(path, body) {
    if (!apiUrl)
      throw new Error(
        'การดำเนินการนี้ต้องเชื่อม API ของระบบเพื่อเตรียมหลักฐาน ยังไม่ได้ตั้งค่า VITE_API_URL',
      );
    const response = await fetch(`${apiUrl.replace(/\/$/, '')}${path}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(20000),
      headers: body
        ? {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
          }
        : {},
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
    if (!response.ok)
      throw new Error(
        response.status === 401 || response.status === 403
          ? 'Session หมดอายุหรือไม่มีสิทธิ์ กรุณาเชื่อม Wallet ใหม่'
          : `API ไม่พร้อมใช้งาน (${response.status}) กรุณาลองใหม่`,
      );
    return response.json();
  }

  async function checkWalletUnchanged(started) {
    const chain = await window.ethereum.request({ method: 'eth_chainId' });
    const accounts = await window.ethereum.request({ method: 'eth_accounts' });
    const identity = current?.account ?? pendingAccount;
    if (
      started !== revision ||
      BigInt(chain) !== BigInt(SEPOLIA_CHAIN_ID) ||
      accounts[0]?.toLowerCase() !== identity?.toLowerCase()
    )
      throw new Error('Wallet หรือเครือข่ายเปลี่ยนแล้ว กรุณาเชื่อมต่อใหม่');
  }

  async function chainPet(petId) {
    const id_ = requireId(petId);
    const state = await contract.getPet(id_);
    const transfer = await contract.getTransfer(id_);
    return {
      id: id_,
      holder: state.holder,
      cardVersion: Number(state.cardVersion),
      transfer: {
        recipient: transfer.recipient === ZeroAddress ? null : transfer.recipient,
        expiry: Number(transfer.expiry),
        status: enumName('transfer', transfer.status),
      },
      ...Object.fromEntries(
        Object.entries({
          identity: state.identity,
          ownership: state.ownership,
          registration: state.registration,
          lost: state.lost,
        }).map(([name, value]) => [name, enumName(name, value)]),
      ),
    };
  }

  return {
    demo: false,
    session: () => current,
    invalidate() {
      revision++;
      current = null;
      csrfToken = undefined;
    },
    async connect() {
      revision++;
      current = null;
      csrfToken = undefined;
      if (!window.ethereum)
        throw new Error('ไม่พบ MetaMask กรุณาติดตั้งก่อนเชื่อมต่อ');
      // อ่านใหม่อีกครั้งก่อนเชื่อมจริง — ครอบคลุมกรณีผู้ใช้เพิ่งตั้งค่าใน /settings หลังเปิดหน้านี้
      address = addressOverride || getContractAddress().address || '';
      if (!isAddress(address) || address === ZeroAddress)
        throw new Error(
          'ยังไม่ได้ตั้งค่า Contract Address — กรุณาไปที่หน้า "ตั้งค่าระบบ" (/settings) แล้ววาง address จากการ deploy',
        );
      await window.ethereum.request({ method: 'eth_requestAccounts' });
      await switchToSepolia();
      provider = new BrowserProvider(window.ethereum);
      if ((await provider.getCode(address)) === '0x')
        throw new Error('ไม่พบ Contract ในเครือข่ายนี้');
      const signer = await provider.getSigner();
      contract = getContract(address, ABI, signer);
      const account = await signer.getAddress();
      const started = revision;
      pendingAccount = account;
      try {
        // SIWE session แบบเดียวกับ admin — backend ยืนยันลายเซ็น/nonce และออก session cookie เอง
        csrfToken = await authenticate({
          account,
          chainId: SEPOLIA_CHAIN_ID,
          domain: location.host,
          origin: location.origin,
          requestNonce: (body) => request('/auth/nonce', body),
          signMessage: (message) => signer.signMessage(message),
          requestVerify: (body) => request('/auth/verify', body),
          isUnchanged: async () => {
            try {
              await checkWalletUnchanged(started);
              return true;
            } catch {
              return false;
            }
          },
        });
      } finally {
        pendingAccount = null;
      }
      if (started !== revision)
        throw new Error('Wallet เปลี่ยนระหว่างเชื่อมต่อ กรุณาลองใหม่');
      current = { account, chainId: SEPOLIA_CHAIN_ID };
      return { ...current };
    },
    async load() {
      const started = revision;
      if (!current) throw new Error('กรุณาเชื่อม Wallet ก่อน');
      if (!fromBlock)
        throw new Error(
          'ยังไม่ได้ตั้งค่า VITE_DEPLOYMENT_BLOCK (block ที่ deploy Contract จริง) — ระบบจะไม่สแกน event จาก block 0 ของ Sepolia กรุณาตั้งค่าตาม deployment manifest',
        );
      await checkWalletUnchanged(started);
      const account = current.account.toLowerCase();
      // ทะเบียนของฉัน = จาก PetRegistered + TransferAccepted แล้วกรอง holder ปัจจุบัน
      const [registered, accepted, requested] = await Promise.all([
        contract.queryFilter(contract.filters.PetRegistered(), fromBlock),
        contract.queryFilter(contract.filters.TransferAccepted(), fromBlock),
        contract.queryFilter(
          contract.filters.TransferRequested(null, null, current.account),
          fromBlock,
        ),
      ]);
      const petIds = [
        ...new Set(
          [...registered, ...accepted].map((log) => log.args.petId.toString()),
        ),
      ];
      const all = await Promise.all(petIds.map((petId) => chainPet(petId)));
      const pets = all.filter((p) => p.holder.toLowerCase() === account);
      // คำขอโอนที่รอฉันยืนยัน — ยัง Pending และยังไม่หมดอายุตรวจใน UI จาก getTransfer จริง
      const incoming = [];
      for (const log of requested) {
        const petId = log.args.petId.toString();
        if (pets.some((p) => p.id === petId)) continue; // ยังเป็นทะเบียนของฉันเอง
        const transfer = await contract.getTransfer(petId);
        if (transfer.status !== 1n) continue; // ต้อง Pending
        incoming.push({
          ...(await chainPet(petId)),
          transfer: {
            recipient: transfer.recipient === ZeroAddress ? null : transfer.recipient,
            expiry: Number(transfer.expiry),
            status: enumName('transfer', transfer.status),
            pendingForMe: true,
          },
        });
      }
      // ข้อพิพาทที่ฉันยื่น
      const opened = await contract.queryFilter(
        contract.filters.DisputeOpened(null, null, current.account),
        fromBlock,
      );
      const disputes = await Promise.all(
        opened.map(async (log) => {
          const disputeId = log.args.disputeId.toString();
          const d = await contract.getDispute(disputeId);
          return {
            id: disputeId,
            petId: d.petId.toString(),
            status: enumName('dispute', d.status),
            frozen: d.frozen,
          };
        }),
      );
      if (started !== revision)
        throw new Error('Wallet เปลี่ยนแล้ว กรุณาเชื่อมใหม่');
      return { pets, incoming, disputes };
    },
    async act(action, input, onStatus = () => {}) {
      const started = revision;
      const s = await refreshAccount();
      if (!events[action]) throw new Error('ไม่รองรับการดำเนินการ');

      let args;
      let result = {};
      if (action === 'registerPet') {
        // digest เตรียมโดย API จากข้อมูล+หลักฐาน+nonce — frontend ไม่แต่ง digest เอง
        const prepared = await request('/pets', input);
        args = [requireDigest(prepared.profileDigest)];
      } else if (action === 'openDispute') {
        const prepared = await request('/disputes', {
          petId: requireId(input.id),
          notes: input.notes,
        });
        args = [requireId(input.id), requireDigest(prepared.evidenceDigest)];
      } else if (action === 'requestTransfer') {
        const recipient = requireRecipient(input.recipient);
        const p = await chainPet(requireId(input.id));
        if (p.transfer.status === 'Pending')
          throw new Error('มีคำขอโอนที่ยังรออยู่ กรุณายกเลิกก่อนสร้างใหม่');
        const expiry = Math.floor(new Date(input.expiry).getTime() / 1000);
        if (!Number.isInteger(expiry) || expiry <= Math.floor(Date.now() / 1000))
          throw new Error('กรุณากำหนดวันหมดอายุที่ยังไม่ผ่านมา');
        args = [requireId(input.id), recipient, expiry];
      } else if (action === 'acceptTransfer') {
        const p = await chainPet(requireId(input.id));
        if (p.transfer.status !== 'Pending') throw new Error('ไม่มีคำขอโอนที่รออยู่');
        if (p.transfer.recipient?.toLowerCase() !== s.account.toLowerCase())
          throw new Error('คำขอนี้กำหนดผู้รับเป็น Wallet อื่น');
        if (p.transfer.expiry <= Math.floor(Date.now() / 1000))
          throw new Error('คำขอโอนหมดอายุแล้ว');
        args = [requireId(input.id)];
      } else {
        // cancelTransfer / reportMissing / reportFound
        const p = await chainPet(requireId(input.id));
        if (action === 'cancelTransfer' && p.transfer.status !== 'Pending')
          throw new Error('ไม่มีคำขอโอนที่รออยู่');
        if (action === 'reportMissing' && p.lost === 'Missing')
          throw new Error('ทะเบียนนี้เป็นสถานะสัตว์หายอยู่แล้ว');
        if (action === 'reportFound' && p.lost !== 'Missing')
          throw new Error('ทะเบียนนี้ไม่ได้อยู่ในสถานะสัตว์หาย');
        args = [requireId(input.id)];
      }

      const signerAccount = s.account;
      if (holderOnly.has(action)) {
        const state = await contract.getPet(args[0]);
        if (state.holder.toLowerCase() !== signerAccount.toLowerCase())
          throw new Error('Wallet นี้ไม่ใช่ผู้ถือทะเบียนนี้');
      }
      await checkWalletUnchanged(started);
      // Simulation ก่อนเปิดหน้าต่างลงนามทุกครั้ง (pattern เดียวกับ admin live service)
      await contract[action].staticCall(...args);
      await checkWalletUnchanged(started);
      onStatus({ status: 'Awaiting signature' });
      const tx = await contract[action](...args);
      const receipt = await confirmTransaction(
        tx,
        (r) =>
          r.logs.some((log) => {
            if (log.address.toLowerCase() !== address.toLowerCase()) return false;
            try {
              return contract.interface.parseLog(log)?.name === events[action];
            } catch {
              return false;
            }
          }),
        onStatus,
      );
      // ดึง petId/disputeId ใหม่จาก event จริงเท่านั้น
      for (const log of receipt.logs) {
        const parsed = contract.interface.parseLog(log);
        if (!parsed) continue;
        if (parsed.name === 'PetRegistered') result.petId = parsed.args.petId.toString();
        if (parsed.name === 'DisputeOpened') result.disputeId = parsed.args.disputeId.toString();
      }
      return result;
    },
  };

  async function refreshAccount() {
    if (!current) throw new Error('กรุณาเชื่อม Wallet ก่อน');
    const signer = await provider.getSigner();
    const account = (await signer.getAddress()).toLowerCase();
    if (account !== current.account.toLowerCase())
      throw new Error('Wallet เปลี่ยนแล้ว กรุณาเชื่อมต่อใหม่');
    return { account, signer };
  }
}
