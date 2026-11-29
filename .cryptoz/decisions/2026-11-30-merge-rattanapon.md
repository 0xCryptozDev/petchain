# Decision: Merge rattanapon/vet-admin → develop

**วันที่:** 2026-11-30
**ผู้ตัดสินใจ:** Coordinator (ตามคำขอผู้ใช้ "merge ของ rattanapon ให้หน่อย")
**สถานะ:** Accepted

## Context
Rattanapon ส่งงาน Vet/Admin workspace ครบแล้วบน `origin/rattanapon/vet-admin` (80b33d2)
— 63 ไฟล์, +6,307 บรรทัด (Admin Workspace, VetPanel, E2E tests, docs, review/test reports)
branch ในเครื่อง (`rattanapon/vet-admin` @ df95e2d) เก่ากว่า remote จึง merge จาก remote โดยตรง

## Decision
- merge `origin/rattanapon/vet-admin` → `develop` ด้วย `--no-ff` (ตาม convention เดิมของ jarukit/contracts) → commit 07918e4
- push ขึ้น `origin/develop` ทันทีเพราะผู้ใช้สั่ง merge และทีมใช้ develop เป็น integration branch

## Verification (รันจริงบนผล merge ก่อน push)
- `node --test` ใน test/e2e — **14/14 pass**
- `vite build` web หลัก — **pass** (31 modules)
- `vite build` admin app (vite app แยกใน features/admin) — **pass**

## หมายเหตุ
- web/ ยังไม่มี package-lock.json → ใช้ `npm install` แทน `npm ci` ได้เท่านั้น
  (ควร commit lockfile ในอนาคตเพื่อให้ install ระเบียบขึ้น)
- Playwright browser specs (test:browser) ยังไม่ได้รันในรอบนี้ — ต้องติดตั้ง browser + เปิด dev server
- main ยังตามหลัง develop — รองานครบทุกคนแล้วค่อย PR develop → main ตามเดิม
