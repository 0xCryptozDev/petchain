/**
 * Seed บัญชีจำลองต้นแบบ (Project.md §15)
 * - Owner A/B, Vet, Reviewer, Committee 1-3 (wallet จาก deterministic derivation)
 *
 * ⚠️ สคริปต์นี้สำหรับ local/test เท่านั้น ห้ามรันบน deployment ที่ใช้งานร่วมกัน:
 * mnemonic เริ่มต้นเป็น BIP-39 test vector สาธารณะ ใครก็ derive address เดิมได้
 * การ assign VET/REVIEWER/COMMITTEE ด้วย mnemonic สาธารณะบน env แชร์กันคือ escalation
 * - NODE_ENV !== development: ต้องตั้ง SEED_MNEMONIC (สุ่มเฉพาะ deployment) และตั้ง NODE_ENV=development
 *   เพื่อยืนยันว่ารู้ว่ากำลัง seed ของจำลอง ไม่เช่นนั้น script จะ abort
 * - SEED_MNEMONIC: derive address ต่อ deployment แทน mnemonic สาธารณะ (อ่านจาก env เท่านั้น ไม่ commit)
 *
 * รัน: cd server && DATABASE_URL=... NODE_ENV=development node prisma/seed.js
 */
const { ethers } = require('ethers');
const { PrismaClient } = require('@prisma/client');

const db = new PrismaClient();

// mnemonic ทดสอบแบบ public (BIP-39 test vector) — ใช้ derive address จำลองเท่านั้น ไม่มีมูลค่า
const PUBLIC_TEST_MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const mnemonic = process.env.SEED_MNEMONIC || PUBLIC_TEST_MNEMONIC;
const nodeEnv = process.env.NODE_ENV || 'development';

if (mnemonic === PUBLIC_TEST_MNEMONIC && nodeEnv !== 'development') {
  console.error(
    '[seed] refusing to seed public test mnemonic with NODE_ENV=' + nodeEnv + '\n' +
    '  seed นี้มอบ role VET/REVIEWER/COMMITTEE ให้ address ที่ derive จาก mnemonic สาธารณะ\n' +
    '  ใช้ได้เฉพาะ local/test: รันด้วย NODE_ENV=development หรือตั้ง SEED_MNEMONIC เฉพาะ deployment'
  );
  process.exit(1);
}
if (mnemonic === PUBLIC_TEST_MNEMONIC) {
  console.warn(
    '[seed] WARNING: seeding PUBLIC test mnemonic (NODE_ENV=development) —\n' +
    '  address เหล่านี้ derive ได้โดยใครก็ได้ ใช้เฉพาะ local/test database เท่านั้น ห้ามใช้กับ env ที่แชร์กัน'
  );
}

async function main() {
  const accounts = [
    { path: "m/44'/60'/0'/0/0", role: 'OWNER', label: 'Owner A' },
    { path: "m/44'/60'/0'/0/1", role: 'OWNER', label: 'Owner B' },
    { path: "m/44'/60'/0'/0/2", role: 'VET', label: 'Vet' },
    { path: "m/44'/60'/0'/0/3", role: 'REVIEWER', label: 'Reviewer' },
    { path: "m/44'/60'/0'/0/4", role: 'COMMITTEE', label: 'Committee 1' },
    { path: "m/44'/60'/0'/0/5", role: 'COMMITTEE', label: 'Committee 2' },
    { path: "m/44'/60'/0'/0/6", role: 'COMMITTEE', label: 'Committee 3' },
  ];
  for (const acc of accounts) {
    const wallet = ethers.HDNodeWallet.fromPhrase(mnemonic, undefined, acc.path);
    const address = ethers.getAddress(wallet.address);
    await db.user.upsert({
      where: { walletAddress: address },
      update: { role: acc.role },
      create: { walletAddress: address, role: acc.role, status: 'active' },
    });
    console.log(`seeded ${acc.label} ${acc.role} ${address}`);
  }
}

main()
  .then(() => console.log('seed done'))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
