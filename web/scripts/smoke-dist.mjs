#!/usr/bin/env node
/**
 * Smoke test หลัง vite build — ตรวจว่า admin Workspace ที่ lazy-mount ที่ /admin
 * มี stylesheet ของ workspace.css ติดมาจริง ไม่ใช่แค่ route ตอบ 200
 * รันหลัง build: node scripts/smoke-dist.mjs (จากโฟลเดอร์ web/)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function listAssets(dir, ext, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listAssets(full, ext, files);
    else if (full.endsWith(ext)) files.push(full);
  }
  return files;
}

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};

try {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const cssFiles = listAssets(dist, '.css');
  const jsFiles = listAssets(dist, '.js');
  const allCss = cssFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
  const allJs = jsFiles.map((f) => readFileSync(f, 'utf8')).join('\n');

  check(cssFiles.length > 0, `มีไฟล์ CSS ใน dist (${cssFiles.length} ไฟล์)`);
  // workspace.css ต้องถูก bundle ติดกับ web หลัก (Workspace lazy-mount ที่ /admin)
  check(/\.pc-app\b/.test(allCss), 'คลาส .pc-app (workspace.css) อยู่ใน CSS bundle');
  check(/pc-navigation-bar|pc-sidebar|pc-workspace-body/.test(allCss), 'คลาส chrome ของ admin (pc-*) อยู่ใน CSS bundle');
  check(/Warm Care|fonts\/noto|noto-sans-thai/.test(allJs + allCss) || /\.woff2/.test(allJs + html), 'ฟอนต์ Noto Sans Thai ถูกอ้างถึง');
  // Workspace ต้องอยู่ใน JS chunk (lazy) และ index.html โหลด entry จริง
  check(/Workspace/.test(allJs) && /pc-page-context/.test(allJs), 'โค้ด admin Workspace อยู่ใน JS bundle');
  // artifact.json ของหน้า /deploy ต้องถูก bundle จริง (bytecode + abi จาก scripts/build-artifact.mjs)
  const artifact = JSON.parse(readFileSync(join(dist, '..', 'src', 'features', 'deploy', 'artifact.json'), 'utf8'));
  check(
    allJs.includes(artifact.bytecode.slice(0, 40)),
    'bytecode จาก artifact.json (/deploy) อยู่ใน JS bundle',
  );
  check(/Deploy ด้วย MetaMask|validate-committee/.test(allJs), 'โค้ดหน้า /deploy อยู่ใน JS bundle');
  // หน้า /settings + contract-config (ผู้ใช้วาง Contract Address ผ่านหน้าเว็บ) ต้องถูก bundle ด้วย
  check(/ตั้งค่าระบบ/.test(allJs), 'หน้า /settings (ตั้งค่าระบบ) อยู่ใน JS bundle');
  check(/petchain\.contractAddress/.test(allJs), 'contract-config (key petchain.contractAddress) อยู่ใน JS bundle');
  check(/\/settings/.test(allJs), 'route /settings ถูกอ้างถึงใน JS bundle');
  // โหมดสาธิตแบบทั้งเว็บ — flag กลาง (demo-mode) + ป้ายต้องถูก bundle จริง
  check(/petchain\.demo/.test(allJs), 'demo-mode flag (key petchain.demo) อยู่ใน JS bundle');
  check(/โหมดสาธิต/.test(allJs), 'ป้าย "โหมดสาธิต" อยู่ใน JS bundle');
  check(/src="\.\//.test(html) || /assets\/index-/.test(html), 'index.html อ้าง entry asset จริง');
} catch (err) {
  console.error('FAIL  อ่าน dist ไม่ได้ — ต้องรัน `npm run build` ก่อน');
  console.error(err.message);
  process.exit(1);
}

if (failures > 0) {
  console.error(`\nsmoke-dist ล้มเหลว ${failures} รายการ`);
  process.exit(1);
}
console.log('\nsmoke-dist ผ่านทั้งหมด');
