/**
 * Seed บัญชีจำลองต้นแบบ (Project.md §15)
 * - Owner A/B, Vet, Reviewer, Committee 1-3 (wallet สมมติจาก deterministic derivation)
 * Wallet เหล่านี้เป็น address ที่ derive จาก seed phrase ทดสอบที่ generate ในเครื่อง
 * ไม่ใช่ private key ของใคร และไม่มี secret ในไฟล์นี้ (สร้างเพื่อทดสอบเท่านั้น)
 *
 * รัน: cd server && DATABASE_URL=... node prisma/seed.js
 */
const { ethers } = require('ethers');
const { PrismaClient } = require('@prisma/client');

const db = new PrismaClient();

// mnemonic ทดสอบแบบ public (BIP-39 test vector) — ใช้ derive address จำลองเท่านั้น ไม่มีมูลค่า
const TEST_MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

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
    const wallet = ethers.HDNodeWallet.fromPhrase(TEST_MNEMONIC, undefined, acc.path);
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
