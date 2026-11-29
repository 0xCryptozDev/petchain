/**
 * Test setup — สร้าง sqlite test database จริงก่อนรัน node --test
 * รันจาก server/: npm test (script นี้รันก่อน node --test อัตโนมัติ)
 * - sync schema.test.prisma จาก prisma/schema.prisma หลัก
 * - prisma db push --force-reset ลงไฟล์ test.db (ลบของเก่าทิ้งทุกครั้ง)
 * - prisma generate ตาม provider ของ test schema
 */
const { execFileSync } = require('child_process');
const path = require('path');

const serverDir = path.resolve(__dirname, '..');
process.chdir(serverDir);

const DB_FILE = path.join(serverDir, 'test.db');
process.env.TEST_DATABASE_URL = 'file:' + DB_FILE.replace(/\\/g, '/');

const prismaCli = require.resolve('prisma/build/index.js');

function run(args) {
  execFileSync(process.execPath, [prismaCli, ...args], { stdio: 'inherit', env: process.env });
}

// 1) sync test schema จาก schema หลัก (กัน drift)
execFileSync(process.execPath, [path.join(serverDir, 'scripts', 'make-sqlite-schema.js')], { stdio: 'inherit' });

// 2) reset + push schema จริงลง sqlite และ generate client
run(['db', 'push', '--force-reset', '--accept-data-loss', '--schema', 'prisma/schema.test.prisma']);

console.log('[test-setup] sqlite ready at', DB_FILE);
