# PetChain — Task Board (CryptozDev)

## ✅ เสร็จแล้ว
- [x] **bootstrap-skeleton** (Coordinator) — โครง repo ครบทั้ง contracts/server/prisma/web/test/docs + stubs, README, LICENSE, .gitignore, .env.example (ไม่มี secret)
- [x] **contract-skeleton** — PetChain.sol: roles, enums, struct, events ครบตาม Project.md §9
- [x] **git-setup-script** — scripts/setup-github.sh → 0xCryptozDev/petchain (public)
- [x] **jarukit (implement)** — PetChain.sol ครบทุกฟังก์ชัน (2026-11-27)
- [x] **rattanapon (implement)** — Vet/Admin pages ครบ + E2E tests + docs (2026-11-30) · merge → develop 07918e4
- [x] **norawat (implement)** — routing ภาพรวม (react-router), shared wallet adapter, Owner dashboard, public QR verify, design tokens กลาง — รีวิวผ่าน (31/31 เทสต์ + build + dist smoke) · **merge → develop 9bf3835** (2026-11-30)
- [x] **jarukit (contract tests)** — automated harness T01–T24+ (solc-js + local EVM + node --test) + **fix EDGE-E1** (dispute ซ้อนปลด freeze ค้าง) + EDGE-E1b — 30/30 ผ่าน · **merge → develop cdc2849** (2026-11-30)
- [x] **kanakarn (implement)** — API ครบ §11: EIP-4361 auth (nonce ใช้ครั้งเดียว, session hash, CSRF), pets/evidence, chip HMAC + AES-256-GCM, vet/admin/disputes, public cards, receipts, indexer (idempotent + reorg), migrations + seed — รีวิวผ่านหลังแก้ 5 🟠 (41/41 เทสต์) · **merge → develop b8fd0f6** (2026-11-30)

## ✅ ยืนยัน Integration บน develop (2026-11-30)
- test/e2e: **14/14** · test/contracts: **30/30** · web: **31/31 + build + smoke** · server: **41/41** — รวม **116 tests ผ่านหมด**

## 🔄 รอบ 2026-11-30 (หลัง closeout — deploy + UI)
- [x] **deploy CLI script** — scripts/deploy-sepolia.mjs (dry-run + guards + committee validation + gas headroom) · รีวิวผ่าน · merge 220d029
- [x] **deploy UI** — หน้า /deploy (MetaMask popup, กรรมการ 3, gas gate จาก RPC จริง) + ปุ่มเชื่อม wallet หน้าแรก · รีวิวผ่าน · merge bae8b3b
- [x] **icon SVG แทน emoji** — มาตรฐานของผู้ใช้: UI ใช้ icon SVG ห้าม emoji (icons.jsx) · merge 5a604ed
- [x] **หน้า /settings** — paste contract address บนเว็บ (localStorage → env fallback) ทุกหน้าอ่านผ่าน contract-config · รีวิวผ่าน · merge a2b8a72
- [x] **hotfix MIN_DEPLOY_WEI** — DeployPage import หลุด ทำหน้า /deploy crash · แก้+push 16fb716
- [x] **UI Polish** — Warm Care ทั้งเว็บ (Home/Owner/Verify) เทียบเท่า admin + skeleton/empty/error states · รีวิวผ่าน+แก้ 2 จุด · merge 32f66ae
- [x] **โหมดสาธิต (Demo Mode)** — ทั้งเว็บ: ปุ่มหน้าแรก, banner ทุกหน้า, บัตรตัวอย่าง verify, `?demo=1` backward-compat · รีวิวพบรูรั่ว 4 จุด → แก้แล้ว (6bb4e3e) · **merge → develop f7dedb5** (2026-11-30)
- [x] **ถอดหน้า /deploy ออก** — ตัดสินใจ deploy ผ่าน Remix IDE/CLI แทน แล้ว paste address ที่ /settings · merge f7b3215 (2026-11-30)
- [x] **แก้ warning ใน PetChain.sol** — verifyAnimal เพิ่ม zero-check evidenceDigest (แบบเดียวกับ openDispute, ABI ไม่เปลี่ยน) · solc 0.8.28+optimizer200+paris = **0 warnings, bytecode 15,119 bytes** · harness **30/30 ผ่าน**
- [x] **ลบ comment ออกจาก PetChain.sol** — ตามคำขอผู้ใช้ (เหลือเฉพาะบรรทัด SPDX) · 26,690 → 22,042 ตัวอักษร · harness **30/30 ผ่านซ้ำ**, bytecode 15,119 bytes ไม่เปลี่ยน · rationale เดิมยังอยู่ใน Project.md + remix-testplan (ยังไม่ commit — รอยืนยันใน Remix ของผู้ใช้)

## ⏳ รอผู้ใช้
- [ ] **deploy-sepolia** — ⚠️ ต้องใช้ wallet/private key ของผู้ใช้ที่มี Sepolia ETH + ขออนุมิติก่อนทุกครั้ง — อ่านข้อจำกัดก่อน deploy ที่ [decisions/2026-11-30-predeploy-limitations.md](decisions/2026-11-30-predeploy-limitations.md)
- [ ] ลบโฟลเดอร์ `W:/SPU/Project/petchain-wt/backend` ตกค้าง (node_modules ติด lock — งานถูก merge หมดแล้ว)

## 📋 Follow-up (ไม่ block การใช้งาน)
- ย้าย `admin/transaction.js` + ฟอนต์ไป `features/shared` (frontend boundary)
- Backend: postgres migration จริงครั้งแรก, cron indexer, rate limit, ล้าง nonce/session expired
- Contract: per-pet dispute counter (O(1)) ก่อนขึ้น mainnet — ดู decision predeploy-limitations
- Playwright browser E2E (ยังไม่มี browser binaries ในเครื่อง)
- ~~PR `develop` → `main` เมื่อทีมโอเค (main ยัง behind 6+)~~ → **เสร็จ 2026-11-30: merge develop→main f562e57, push แล้วทั้ง 2 branch** (รวม deploy Sepolia 0xc6438...d41a + 116 tests + Slide.md/Poster.md)
