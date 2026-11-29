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

## ⏳ รอผู้ใช้
- [ ] **deploy-sepolia** — ⚠️ ต้องใช้ wallet/private key ของผู้ใช้ที่มี Sepolia ETH + ขออนุมิติก่อนทุกครั้ง — อ่านข้อจำกัดก่อน deploy ที่ [decisions/2026-11-30-predeploy-limitations.md](decisions/2026-11-30-predeploy-limitations.md)
- [ ] ลบโฟลเดอร์ `W:/SPU/Project/petchain-wt/backend` ตกค้าง (node_modules ติด lock — งานถูก merge หมดแล้ว)

## 📋 Follow-up (ไม่ block การใช้งาน)
- ย้าย `admin/transaction.js` + ฟอนต์ไป `features/shared` (frontend boundary)
- Backend: postgres migration จริงครั้งแรก, cron indexer, rate limit, ล้าง nonce/session expired
- Contract: per-pet dispute counter (O(1)) ก่อนขึ้น mainnet — ดู decision predeploy-limitations
- Playwright browser E2E (ยังไม่มี browser binaries ในเครื่อง)
- PR `develop` → `main` เมื่อทีมโอเค (main ยัง behind 6+)
