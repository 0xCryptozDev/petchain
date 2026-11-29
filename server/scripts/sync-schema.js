/**
 * Copy prisma/schema.prisma + prisma/migrations จาก repo root มาไว้ใต้ server/prisma/
 * เหตุผล: prisma generate/migrate ต้องหา package.json จาก project root ของ schema —
 * ถ้า schema อยู่นอก server/ มันจะพยายาม auto-install ที่ root แล้วพัง
 * schema ต้นทาง (repo root) ยังเป็น source of truth เสมอ — ห้ามแก้ไฟล์ copy มือ
 * รันจาก server/: node scripts/sync-schema.js
 */
const fs = require('fs');
const path = require('path');

const serverPrisma = path.resolve(__dirname, '../prisma');
const rootPrisma = path.resolve(serverPrisma, '../../prisma');
const rootSchema = path.join(rootPrisma, 'schema.prisma');

if (!fs.existsSync(rootSchema)) {
  console.error('schema not found at', rootSchema);
  process.exit(1);
}
fs.mkdirSync(serverPrisma, { recursive: true });
fs.copyFileSync(rootSchema, path.join(serverPrisma, 'schema.prisma'));

const rootMigrations = path.join(rootPrisma, 'migrations');
if (fs.existsSync(rootMigrations)) {
  const dest = path.join(serverPrisma, 'migrations');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(rootMigrations, dest, { recursive: true });
}
console.log('synced schema + migrations from repo root to server/prisma/');
