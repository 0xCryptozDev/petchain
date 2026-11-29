/**
 * Owner demo service — ข้อมูลจำลองใน memory แยกชัดจากธุรกรรมจริง
 * รูปร่างข้อมูลต้องตรงกับ live.js (pets/incoming/disputes) เพื่อใช้ UI เดียวกัน
 * ไม่มี Etherscan link ปลอม และไม่อ้างว่าเป็นธุรกรรมจริง
 */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ACCOUNTS = {
  ownerA: { account: '0x1111111111111111111111111111111111111111', label: 'Owner A' },
  ownerB: { account: '0x2222222222222222222222222222222222222222', label: 'Owner B' },
};

const state = {
  ownerA: {
    pets: [
      {
        id: '1',
        holder: ACCOUNTS.ownerA.account,
        cardVersion: 1,
        identity: 'Verified',
        ownership: 'Verified',
        registration: 'Active',
        lost: 'Normal',
        transfer: { recipient: ACCOUNTS.ownerB.account, expiry: 0, status: 'Pending' },
      },
      {
        id: '2',
        holder: ACCOUNTS.ownerA.account,
        cardVersion: 0,
        identity: 'Unverified',
        ownership: 'Pending',
        registration: 'Pending',
        lost: 'Missing',
        transfer: { recipient: null, expiry: 0, status: 'None' },
      },
    ],
    incoming: [],
    disputes: [
      { id: '1', petId: '2', status: 'Submitted', frozen: false },
    ],
  },
  ownerB: {
    pets: [],
    incoming: [
      {
        id: '1',
        holder: ACCOUNTS.ownerA.account,
        cardVersion: 1,
        identity: 'Verified',
        ownership: 'Verified',
        registration: 'Active',
        lost: 'Normal',
        transfer: {
          recipient: ACCOUNTS.ownerB.account,
          expiry: Math.floor(Date.now() / 1000) + 86400 * 7,
          status: 'Pending',
          pendingForMe: true,
        },
      },
    ],
    disputes: [],
  },
};

export function createDemoService() {
  let current = null;
  let pendingPet = 2;
  let pendingDispute = 1;
  const data = () => state[current];

  function movePet(requestedId, from, to) {
    const source = state[from].pets.find((p) => p.id === requestedId);
    if (!source) return;
    state[from].pets = state[from].pets.filter((p) => p.id !== requestedId);
    source.holder = ACCOUNTS[to].account;
    source.transfer = { recipient: null, expiry: 0, status: 'Accepted' };
    source.cardVersion += 1; // บัตรรุ่นเก่า Superseded ตาม contract
    state[to].pets.push(source);
  }

  return {
    demo: true,
    session: () => current ? { ...ACCOUNTS[current] } : null,
    invalidate() {
      current = null;
    },
    setAccount(role) {
      current = role;
    },
    async connect() {
      if (!current) current = 'ownerA';
      return { ...ACCOUNTS[current] };
    },
    async load() {
      await wait(350);
      const snapshot = data();
      return {
        pets: snapshot.pets.map((p) => ({ ...p, transfer: { ...p.transfer } })),
        incoming: snapshot.incoming.map((p) => ({ ...p, transfer: { ...p.transfer } })),
        disputes: snapshot.disputes.map((d) => ({ ...d })),
      };
    },
    async act(action, input, onStatus = () => {}) {
      await wait(300);
      onStatus({ status: 'Awaiting signature' });
      await wait(300);
      onStatus({ status: 'Submitted' });
      onStatus({ status: 'Confirming' });
      await wait(500);
      const pets = data().pets;
      const pet = pets.find((p) => p.id === input.id);
      switch (action) {
        case 'registerPet':
          if (!input.name?.trim()) throw new Error('กรุณากรอกชื่อสัตว์');
          pendingPet += 1;
          pets.push({
            id: String(pendingPet),
            holder: ACCOUNTS[current].account,
            cardVersion: 0,
            identity: 'Unverified',
            ownership: 'Pending',
            registration: 'Pending',
            lost: 'Normal',
            transfer: { recipient: null, expiry: 0, status: 'None' },
          });
          onStatus({ status: 'Confirmed' });
          return { petId: String(pendingPet) };
        case 'requestTransfer':
          if (!pet) throw new Error('ไม่พบทะเบียนนี้');
          if (pet.transfer.status === 'Pending') throw new Error('มีคำขอโอนที่ยังรออยู่');
          if (!/^0x[0-9a-fA-F]{40}$/.test(input.recipient || '')) throw new Error('Wallet ผู้รับโอนไม่ถูกต้อง');
          pet.transfer = { recipient: input.recipient, expiry: Math.floor(new Date(input.expiry).getTime() / 1000), status: 'Pending' };
          break;
        case 'cancelTransfer':
          if (pet?.transfer.status !== 'Pending') throw new Error('ไม่มีคำขอโอนที่รออยู่');
          pet.transfer = { ...pet.transfer, status: 'Cancelled' };
          break;
        case 'acceptTransfer': {
          const incoming = data().incoming.find((p) => p.id === input.id);
          if (!incoming) throw new Error('ไม่มีคำขอโอนที่รอฉันยืนยัน');
          movePet(incoming.id, incoming.holder === ACCOUNTS.ownerA.account ? 'ownerA' : 'ownerB', current);
          data().incoming = data().incoming.filter((p) => p.id !== input.id);
          onStatus({ status: 'Confirmed' });
          return {};
        }
        case 'reportMissing':
          if (!pet) throw new Error('ไม่พบทะเบียนนี้');
          if (pet.lost === 'Missing') throw new Error('ทะเบียนนี้เป็นสถานะสัตว์หายอยู่แล้ว');
          pet.lost = 'Missing';
          if (pet.transfer.status === 'Pending') pet.transfer = { ...pet.transfer, status: 'Cancelled' };
          break;
        case 'reportFound':
          if (!pet) throw new Error('ไม่พบทะเบียนนี้');
          if (pet.lost !== 'Missing') throw new Error('ทะเบียนนี้ไม่ได้อยู่ในสถานะสัตว์หาย');
          pet.lost = 'Normal';
          break;
        case 'openDispute':
          if (!pet) throw new Error('ไม่พบทะเบียนนี้');
          if (!input.notes?.trim()) throw new Error('กรุณาบันทึกเหตุผลและหลักฐานประกอบ');
          pendingDispute += 1;
          data().disputes.push({ id: String(pendingDispute), petId: pet.id, status: 'Submitted', frozen: false });
          onStatus({ status: 'Confirmed' });
          return { disputeId: String(pendingDispute) };
        default:
          throw new Error('ไม่รองรับการดำเนินการ');
      }
      onStatus({ status: 'Confirmed' });
      return {};
    },
  };
}

