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
| `POST /auth/nonce` | เชื่อม Wallet | `{nonce, message}` — SIWE ตาม handoff ของ rattanapon |
| `POST /auth/verify` | หลังลงนาม | `{csrfToken}` + HttpOnly session cookie |
| `POST /pets` | กดยื่นลงทะเบียน (มี session แล้ว) | `{profileDigest}` — นำไป sign `registerPet(profileDigest)` |
| `POST /disputes` | ยื่นข้อพิพาท | `{evidenceDigest}` — นำไป sign `openDispute(petId, evidenceDigest)` |

- เชื่อม Wallet ทำ SIWE handshake แบบเดียวกับ admin ผ่าน `features/owner/auth-handshake.js` (pure + DI, เทสต์ด้วย mock ใน `web/test/auth-handshake.test.js`) — **ยังไม่ได้เทสต์กับ backend จริง** เพราะ `/auth/*` ยัง 501 ต้องเทสต์ซ้ำเมื่อ kanakarn merge
- `GET /pets/me` ยังไม่เรียก — หน้า Owner อ่านสถานะจาก Chain ตรง ข้อมูลโปรไฟล์ (ชื่อ ฯลฯ) ยังไม่แสดงจนกว่า API พร้อม
- Digest ต้องมาจาก API เท่านั้น frontend ปฏิเสธค่า `0x000…0` หรือรูปแบบผิด (`requireDigest`)
- หน้า Owner (live) ต้องตั้ง `VITE_DEPLOYMENT_BLOCK` — ระบบปฏิเสธสแกน event จาก block 0 ของ Sepolia

## สาธารณะ `/verify`

- QR ชี้ `https://<host>/verify?pet=<petId>&v=<cardVersion>` (สร้างด้วย `buildVerifyUrl` ใน `features/public/verify-token.js`)
- อ่าน `getCardStatus(petId)` + `getPet(petId)` ผ่าน `JsonRpcProvider` — แสดงสถานะบัตร รุ่นบัตร สถานะทะเบียน สัตว์หาย การยืนยันตัวสัตว์; ไม่แสดง wallet ผู้ถือ ชื่อ หรือชิป
- ทะเบียนที่ยังไม่มีบัตร (status 3) ไม่อ่านรายละเอียดเพิ่ม — ลดข้อมูลที่เปิดเผย
- กรณี revert จาก RPC ใช้ข้อความเป็นกลาง "ตรวจสอบไม่สำเร็จ" ไม่สรุปว่าทะเบียนไม่มีจริง
- ข้อความกำกับหน้าเสมอ: QR คัดลอกได้ไม่ยืนยันตัวสัตว์ ต้องอ่านชิปจริงเมื่อจำเป็น (Project.md §7.2)

## ผลทดสอบจริง (2026-11-30, หลังแก้ cryptoz-review)

- `npm test` — node --test 31 tests, 31 pass, 0 fail (verify-token, registry-format, wallet-errors, auth-handshake mock)
- `npm run build` — vite build ผ่าน (workspace.css ติด lazy chunk `Workspace-*.css` 54.32 kB สำหรับ /admin)
- `node scripts/smoke-dist.mjs` — ยืนยัน stylesheet ของ Workspace อยู่ใน bundle จริง ผ่านทั้งหมด
- admin standalone build — vite build ผ่าน, 717ms
- Smoke ผ่าน `vite preview` — `/`, `/verify`, `/owner`, `/admin` 200 และ `Workspace-*.css` ถูก serve พร้อมคลาส `pc-app`
- Playwright E2E — **ข้าม**: ไม่มี browser binaries (`%LOCALAPPDATA%/ms-playwright` ว่าง) และ `test/e2e` ยังไม่มี node_modules ใน worktree; spec เดิมครอบ admin app ของ rattanapon ซึ่งไม่ได้แก้พฤติกรรม

## ข้อจำกัด

- Owner ค้นทะเบียนจาก event ทั้งช่วง deployment — ไม่มี pagination/indexer เหมาะกับ MVP เท่านั้น
- `registerPet`/`openDispute`/SIWE handshake ใช้กับ backend จริงไม่ได้จนกว่า kanakarn implement `/auth/*`, `/pets`, `/disputes` (ขณะนี้ 501) — handshake ยืนยันด้วย mock test ฝั่ง client เท่านั้น
- ไม่มี QR generator บนบัตรดิจิทัลในหน้า Owner ยัง (บัตรเต็มรูปแบบออกโดย Reviewer) — `buildVerifyUrl` พร้อมใช้เมื่อทำหน้าบัตร
