/**
 * สร้าง prisma/schema.sqlite.prisma จาก prisma/schema.prisma
 * ใช้เฉพาะ test env (Prisma ไม่รองรับ provider สลับผ่าน env ตรง ๆ)
 * รันจาก server/: node scripts/make-sqlite-schema.js
 */
const fs = require('fs');
const path = require('path');

const rootSchema = path.resolve(__dirname, '../../prisma/schema.prisma');
// เขียนไว้ใน server/prisma/ เพื่อให้ prisma generate หา project root (package.json) ถูกต้อง
const outPath = path.resolve(__dirname, '../prisma/schema.test.prisma');

let src = fs.readFileSync(rootSchema, 'utf8');
src = src.replace('provider = "postgresql"', 'provider = "sqlite"');
src = src.replace('url      = env("DATABASE_URL")', 'url      = env("TEST_DATABASE_URL")');
if (src.includes('provider = "postgresql"') || src.includes('url      = env("DATABASE_URL")')) {
  console.error('failed to rewrite datasource block');
  process.exit(1);
}
fs.writeFileSync(outPath, '// AUTO-GENERATED จาก prisma/schema.prisma โดย server/scripts/make-sqlite-schema.js — ห้ามแก้มือ\n' + src);
console.log('wrote', outPath);
