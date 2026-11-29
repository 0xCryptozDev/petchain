# Owner/Public integration — นรวัฒน์

สถานะ: Frontend (routing ภาพรวม, shared wallet adapter, Owner dashboard, Public verify) พัฒนาแล้วบน branch `norawat/owner-public` ผ่าน `vite build` และ `node --test` จริง Contract address/API จริงยังรอ deployment manifest (jarukit) — ข้อตกลง payload ด้านล่างเป็นข้อเสนอร่วมกับ kanakarn

## การเปิดใช้งาน

```powershell
cd web
npm install
npm run dev          # web หลัก port 5173
npm test             # node --test สำหรับ pure modules
npm run build        # ผลอยู่ web/dist/
node node_modules/vite/bin/vite.js build --config src/features/admin/vite.config.js   # admin standalone (ยังใช้ได้เหมือนเดิม)
```

Routes ของ web หลัก (`web/src/App.jsx`):

| Route | หน้า | Feature |
|---|---|---|
| `/` | Home | shared (App.jsx) |
| `/verify` | ตรวจบัตรสาธารณะ ไม่ต้องมี Wallet | `features/public` |
| `/owner` | สัตว์ของฉัน + คำขอโอนที่รอฉันยืนยัน | `features/owner` |
| `/owner/register` | ยื่นลงทะเบียน | `features/owner` |
| `/owner/pet/:id` | รายละเอียด: โอน / สัตว์หาย / ข้อพิพาท | `features/owner` |
| `/owner/disputes` | ข้อพิพาทของฉัน | `features/owner` |
| `/admin` | Vet/Admin workspace (lazy mount แบบเต็มหน้า) | `features/admin` (rattanapon) |
| `/vet` | redirect → `/admin` | — |

`/owner?demo=1` เป็นโหมดสาธิต in-memory; `/admin` มี `?demo=1` ของตัวเองตามเดิม โครงสร้าง standalone vite app ของ admin ไม่ถูกลบ — ยัง build และรันแยกได้

## ตัวแปร env (คัดลอกจาก `web/.env.example` เป็น `.env.local`)

`VITE_CHAIN_ID`, `VITE_CONTRACT_ADDRESS`, `VITE_API_URL`, `VITE_RPC_URL` (public RPC เท่านั้น ห้าม secret), `VITE_EXPLORER_URL`, `VITE_DEPLOYMENT_BLOCK` (เริ่มค้น event ของ Owner)

## Shared wallet adapter (`features/shared/wallet.js`)

- `connect()` — eth_requestAccounts → `switchToSepolia()` → ตรวจ `chainId === 11155111n` (เทียบ BigInt แก้บั๊กเดิมของ skeleton ที่ handoff ระบุไว้)
- `switchToSepolia()` — สลับเครือข่าย, กรณี 4902 เพิ่ม Sepolia ด้วย RPC สาธารณะ (`DEFAULT_SEPOLIA_RPC`), กรณี 4001 แจ้งว่าผู้ใช้ปฏิเสธ
- `watchWallet(onChange)` — ฟัง `accountsChanged`/`chainChanged`, คืนฟังก์ชัน cleanup
- `mapWalletError(error)` — pure, จำแนก rejected / pending-request / insufficient-funds / network / unknown เป็นข้อความไทย
- `TX_STATUS_LABELS`, `isFinalTxStatus()` — สถานะ Awaiting signature → Submitted → Confirming → Confirmed/Failed/Rejected เกณฑ์ 2 confirmations (Project.md §17.4)
- ฟังก์ชันเดิมที่ rattanapon ใช้ (`switchToSepolia`, `getContract`, `SEPOLIA_CHAIN_ID`, explorer URLs) คง signature เดิม — admin build ไม่พัง (ยืนยันด้วย build จริง)

## ข้อตกลง API ฝั่ง Owner (เสนอกับ kanakarn)

| Endpoint | เรียกเมื่อ | Response ที่ frontend อ่าน |
|---|---|---|
| `POST /pets` | กดยื่นลงทะเบียน (หลัง login SIWE) | `{profileDigest}` — นำไป sign `registerPet(profileDigest)` |
| `POST /disputes` | ยื่นข้อพิพาท | `{evidenceDigest}` — นำไป sign `openDispute(petId, evidenceDigest)` |

- `GET /pets/me` ยังไม่เรียก — หน้า Owner อ่านสถานะจาก Chain ตรง ข้อมูลโปรไฟล์ (ชื่อ ฯลฯ) ยังไม่แสดงจนกว่า API พร้อม
- Digest ต้องมาจาก API เท่านั้น frontend ปฏิเสธค่า `0x000…0` หรือรูปแบบผิด (`requireDigest`)
- Auth ใช้ SIWE + CSRF เดียวกับ handoff ของ rattanapon (`docs/vet-admin-integration.md`)

## สาธารณะ `/verify`

- QR ชี้ `https://<host>/verify?pet=<petId>&v=<cardVersion>` (สร้างด้วย `buildVerifyUrl` ใน `features/public/verify-token.js`)
- อ่าน `getCardStatus(petId)` + `getPet(petId)` ผ่าน `JsonRpcProvider` — แสดงสถานะบัตร รุ่นบัตร สถานะทะเบียน สัตว์หาย การยืนยันตัวสัตว์; ไม่แสดง wallet ผู้ถือ ชื่อ หรือชิป
- ทะเบียนที่ยังไม่มีบัตร (status 3) ไม่อ่านรายละเอียดเพิ่ม — ลดข้อมูลที่เปิดเผย
- ข้อความกำกับหน้าเสมอ: QR คัดลอกได้ไม่ยืนยันตัวสัตว์ ต้องอ่านชิปจริงเมื่อจำเป็น (Project.md §7.2)

## ผลทดสอบจริง (2026-11-30)

- `npm test` — node --test 26 tests, 26 pass, 0 fail (verify-token, registry-format, wallet-errors)
- `npm run build` — vite build ผ่าน, 212 modules, 1.06s
- admin standalone build — vite build ผ่าน, 715ms
- Smoke test ด้วย `vite preview` — `/`, `/verify`, `/owner`, `/owner?demo=1`, `/admin`, `/vet` ทุก route 200
- Playwright E2E — **ข้าม**: ไม่มี browser binaries (`%LOCALAPPDATA%/ms-playwright` ว่าง) และ `test/e2e` ยังไม่มี node_modules ใน worktree; spec เดิมครอบ admin app ของ rattanapon ซึ่งไม่ได้แก้พฤติกรรม

## ข้อจำกัด

- Owner ค้นทะเบียนจาก event ทั้งช่วง deployment — ไม่มี pagination/indexer เหมาะกับ MVP เท่านั้น
- `registerPet`/`openDispute` ใช้งานจริงไม่ได้จนกว่า API จะ implement `/pets` และ `/disputes` (ขณะนี้ 501)
- ไม่มี QR generator บนบัตรดิจิทัลในหน้า Owner ยัง (บัตรเต็มรูปแบบออกโดย Reviewer) — `buildVerifyUrl` พร้อมใช้เมื่อทำหน้าบัตร
