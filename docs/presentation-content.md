# PetChain — คอนเทนต์แพ็กสำหรับ Slide + Poster Infographic A0

> รวบรวมจากข้อมูลจริงใน repo (README, Project.md, Team.md, Task Board, ผลเทสต์) — ทุกตัวเลขอ้างอิงได้
> วันที่รวบรวม: 2026-11-30

---

## 0. ข้อความหลัก (ใช้ซ้ำได้ทั้งเล่ม/ทั้งแผ่น)

- **ชื่อ:** PetChain — Blockchain Pet Identity & Ownership Registry
- **Tagline:** "ทะเบียน + บัตรดิจิทัลสัตว์เลี้ยงบน Ethereum Sepolia — ตรวจสอบได้ โอนได้ ห้ามโกง"
- **Elevator pitch (1 ประโยค):** PetChain เปลี่ยนทะเบียนสัตว์เลี้ยงให้เป็นบัตรดิจิทัลบน blockchain ที่ป้องกันการรับรองชิปซ้ำ ตรวจสอบเจ้าของได้จากทุกที่ด้วย QR และตัดสินข้อพิพาทแบบอนุมัติ 2 ใน 3 ของคณะกรรมการ

---

## 1. ปัญหา (Problem) — สำหรับสไลด์เปิด / กล่องบนสุดของ poster

1. ทะเบียนสัตว์ในระบบเดิมอยู่กับศูนย์/ฐานข้อมูลเดียว → **ไม่โปร่งใส ตรวจสอบไม่ได้จากภายนอก**
2. **รับรองไมโครชิปซ้ำ** ได้ — ชิปเดียวกันถูกผูกหลายทะเบียน/หลายเจ้าของ
3. **โอนทะเบียนโดยไม่ยินยอมเจ้าของเดิม** (ขายตัดต่อ ขโมยแล้วอ้างสิทธิ์)
4. ข้อพิพาทเรื่องเจ้าของ **ไม่มีกลไกกลางที่โปร่งใส** ให้ตัดสินและบันทึกผล
5. เวลาหาย — คนเจอสัตว์ **เช็คทะเบียนเจ้าของตัวจริงไม่ได้**

## 2. ทางออก (Solution) — จุดขาย 6 ข้อ

1. **ทะเบียนบน chain** — สถานะทะเบียน/บัตร/ประวัติโอน อยู่บน Sepolia ตรวจย้อนหลังได้ตลอด
2. **กันชิปซ้ำ** — chip token ผูกทะเบียนได้ 1 ทะเบียน (`ChipTokenAlreadyBound`)
3. **รับรอง 2 ชั้น** — Vet รับรองตัวสัตว์ (ชิป) + Reviewer รับรองเจ้าของ (หลักฐาน) ครบทั้งคู่ถึงออกบัตรได้
4. **โอนสองฝ่าย** — เจ้าของขอ + ผู้รับกดรับ ทั้งคู่ต้อง sign ทุกครั้ง มี expiry/ยกเลิกได้
5. **ข้อพิพาทแบบมีกระบวนการ** — รับเรื่อง → freeze ทะเบียน → กรรมการเสนอผล → **อนุมัติ 2 ใน 3** ถึง execute
6. **QR สาธารณะ** — คนทั่วไปสแกนดูสถานะบัตรได้ **ไม่ต้องมี wallet**

## 3. ตัวเลขสำคัญ (Key Numbers) — ใส่ stat block ใหญ่ ๆ

| ตัวเลข | คืออะไร | แหล่งอ้างอิง |
|---|---|---|
| **116 เทสต์ผ่านหมด** | contract 30 + API 41 + web 31 + E2E 14 | ทดสอบรันจริงบน develop 2026-11-30 |
| **30/30** | contract harness ครอบกรณี T01–T24 + edge cases (solc-js + local EVM) | test/contracts |
| **24,576 → 15,119 bytes** | จำกัดขนาด bytecode ของ chain vs ของเรา (optimizer 200) | ผล compile จริง |
| **2 ใน 3** | จำนวนกรรมการที่ต้องอนุมัติผลตัดสิน/เปลี่ยนคณะกรรมการ | PetChain.sol |
| **7 วัน** | อายุ proposal (PROPOSAL_TTL = 604800 วินาที) | PetChain.sol |
| **0 ข้อมูลส่วนตัวบน chain** | เก็บเฉพาะ digest + nonce เท่านั้น | Project.md §ความเป็นส่วนตัว |
| **1 ทะเบียนต่อ chip token** | unique binding กันชิปซ้ำ | PetChain.sol |

- Contract address (deploy จริง 2026-11-30): `0xc6438e2b813b70e7a453b516b16a8d227409d41a`
  (Sepolia, chain ID 11155111 — สถานะ verify บน Etherscan กำลังดำเนินการ)
- Compiler: Solidity **0.8.28** + OpenZeppelin **AccessControl** · optimizer 200 runs

## 4. ผู้เล่นในระบบ (Roles) — ทำเป็นแถว icon

| บทบาท | สิ่งที่ทำได้ |
|---|---|
| **Owner** | ลงทะเบียน, ขอโอน/รับโอน/ยกเลิก, แจ้งหาย/พบตัว, ยื่นข้อพิพาท |
| **Vet** | รับรองตัวสัตว์ + ผูก chip token (ตรวจซ้ำไม่ได้), ช่วยแจ้งพบตัว |
| **Reviewer (Admin)** | รับรองเจ้าของ, ออกบัตร, คัดกรองข้อพิพาท, ระงับทะเบียน |
| **Committee ×3** | เสนอ/อนุมัติผลตัดสินและการเพิกถอน — ต้องได้ **2 ใน 3** |
| **ประชาชน (ไม่ต้องมี wallet)** | สแกน QR ดูสถานะบัตร: Valid / Suspended / Revoked / รุ่นเก่า |

## 5. Flow หลัก (ทำเป็น diagram แนวนอนบน poster)

**ลงทะเบียน → ออกบัตร:**
Owner `registerPet` (Pending) → Vet `verifyAnimal` (ผูกชิป, กันซ้ำ) → Reviewer `verifyOwnership` → Reviewer `issueCard` → สถานะ **Active** + บัตรรุ่น v1

**โอนทะเบียน (สองฝ่าย):**
Owner `requestTransfer` (ตั้ง expiry) → ผู้รับ `acceptTransfer` → เปลี่ยน holder + **บัตรรุ่น +1** (รุ่นเก่ากลายเป็น Superseded อัตโนมัติ)

**ข้อพิพาท:**
Claimant `openDispute` (ไม่ freeze ทันที กันกลั่นแกล้ง) → Reviewer รับเรื่อง → **ทะเบียน freeze** (โอนไม่ได้) → กรรมการเสนอผล (RejectClaim / ChangeHolder / MarkUnresolved) → อนุมัติ 2 ใน 3 → execute + ปลด freeze

## 6. ความปลอดภัย + ความเป็นส่วนตัว (Security & Privacy) — สไลด์จารุกิตติ์/ฆนาการ

- **ไม่มี PII บน chain** — เลขชิปดิบ ชื่อ ที่อยู่ เอกสาร ห้ามขึ้น chain/calldata/events เก็บเป็น `bytes32` digest (+nonce กันดู digest ซ้ำ)
- **chip token = HMAC จาก backend** — ไม่ใช่เลขชิปจริง ใช้เพื่อ unique binding เท่านั้น
- **Role-based access (OpenZeppelin AccessControl)** — ผู้ไม่มีสิทธิ์เรียกไม่ได้ทุกฟังก์ชัน (เทสต์ T13 พิสูจน์)
- **Auth ฝั่ง API: EIP-4361 (Sign-In with Ethereum)** — nonce ใช้ครั้งเดียว, session hash, CSRF protection
- **กัน replay/double vote** — proposalId ผูก (dispute, outcome, reason, nonce), โหวตซ้ำ revert `DuplicateApproval`, โหวตคนเดียวไม่ execute
- **กันกลั่นแกล้งข้อพิพาท** — openDispute ไม่ freeze ทันที ต้อง Reviewer คัดกรองก่อน
- **Event indexer แบบ idempotent + reorg handling** — ตรวจ receipt จาก chain จริงก่อนยอมรับ
- **ห้ามแสดงธุรกรรมสำเร็จก่อนยืนยันบน chain** (กฎทีม)

## 7. Tech Stack — ตารางสั้น

| ชั้น | เทคโนโลยี |
|---|---|
| Smart Contract | Solidity 0.8.28 + OpenZeppelin AccessControl · compile/deploy ผ่าน Remix IDE |
| Network | Ethereum Sepolia (chain ID 11155111) · MetaMask · Sepolia Etherscan |
| Backend | Node.js + Express + Prisma + PostgreSQL · EIP-4361 auth · Sepolia RPC event indexer |
| Frontend | React + Vite + Tailwind CSS + ethers v6 + react-router · QR สาธารณะ |
| Testing | solc-js + local EVM harness (contract) · node --test (API/web/E2E) · git branch per role + PR review |

## 8. ทีม (4 คน) + ผลงานเด่นของแต่ละคน

| สมาชิก | บทบาท | ส่งมอบ |
|---|---|---|
| **จารุกิตติ์** (jarukit) | Blockchain Developer | PetChain.sol ครบทุกฟังก์ชัน, harness 30 เทสต์, deploy Sepolia, ค้นพบ+แก้ EDGE-E1 (dispute ซ้อน lock ทะเบียน) |
| **ฆนาการ** (kanakarn) | Backend Developer | API ครบ §11: EIP-4361 auth, chip HMAC + AES-256-GCM, indexer idempotent+reorg, migrations+seed — 41 เทสต์ |
| **นรวัฒน์** (norawat) | Owner & Public Frontend | routing, shared wallet adapter, Owner dashboard, QR verify สาธารณะ, design tokens, โหมดสาธิตทั้งเว็บ |
| **รัตนพล** (rattanapon) | Vet/Admin Frontend & QA | Vet/Admin pages, E2E 14 เทสต์, test matrix, เอกสาร |

**Workflow:** แต่ละคนแยก branch → PR เข้า `develop` → สมาชิกรีวิวอย่างน้อย 1 คน → merge

## 9. การสาธิต (Demo Script) — เส้นทาง 3 นาที

1. **ลงทะเบียน:** Owner A ลงทะเบียนน้องหมา (โหมดสาธิตหรือ live) → สถานะ Pending
2. **รับรอง:** Vet ตรวจชิป + ผูก token → Reviewer รับรองหลักฐานเจ้าของ → ออกบัตร v1 (Active)
3. **กันชิปซ้ำ:** พยายามผูกชิปเดิมกับทะเบียน 2 → **ระบบปฏิเสธ** (จุดขาย!)
4. **QR:** สแกนบัตรด้วยมือถือ (ไม่มี wallet) → เห็นสถานะ Valid
5. **โอน:** Owner A ขอโอน → Owner B รับ → บัตรเป็นรุ่น v2
6. **ข้อพิพาท:** ยื่นข้อพิพาท → freeze → กรรมการ 2 คนอนุมัติผล → ปลด freeze ตามผล

> มีโหมดสาธิตในเว็บ (demo mode) รันได้ทุก flow แม้ไม่ต่อ chain — ใช้สำรองเวลาเน็ต/RPC ล่ม

## 10. ข้อจำกัดต้นแบบ (ต้องระบุตามกฎทีม §12 — ห้ามอ้างเกินจริง)

- รันบน **Sepolia testnet** เท่านั้น (ต้นแบบนักศึกษา ไม่ใช่ production)
- ข้อพิพาทซ้อน ≥2 เรื่องต่อทะเบียน: ตัดสินตามลำดับรับเรื่องแบบย้อนกลับ (แนวปฏิบัติชั่วคราว มีรายงานผลทดสอบรองรับ)
- ยังไม่จำกัดจำนวน dispute ต่อทะเบียน (gas DoS ได้ในทฤษฎี) — เป็น blocker หากขึ้น mainnet ต้องแก้ก่อน
- Backend ยังไม่มี cron indexer + postgres production migration
- ห้ามอ้างว่ารองรับการใช้งานจริงระดับประเทศ — เป็น **ต้นแบบเชิงพิสูจน์แนวคิด**

## 11. อนาคต (Future Work)

- per-pet dispute counter (แก้ gas DoS + dispute ซ้อน) — ปูทางขึ้น mainnet
- cron indexer + rate limit + postgres production
- Playwright browser E2E
- ระบบแจ้งเตือน (สัตว์หาย) + ผูกกับฐานข้อมูลศูนย์รับเลี้ยง

---

# โครงสไลด์ (แนะนำ 12 แผ่น ตรงการแบ่งพูด 4 คนของ Team.md §11)

| # | หัวสไลด์ | เนื้อหา | ผู้พูด |
|---|---|---|---|
| 1 | ชื่อโปรเจกต์ + tagline | โลโก้/ภาพบัตรสัตว์ + ชื่อทีม | จารุกิตติ์ |
| 2 | ปัญหา | 5 ข้อจาก §1 — จุดใหญ่ "รับรองชิปซ้ำ/โอนโดยไม่ยินยอม" | จารุกิตติ์ |
| 3 | ทำไมต้อง Blockchain | ความโปร่งใส, ไม่มีเจ้าของเดี่ยว, immutable audit trail — พร้อมบอกว่าใช้ **Sepolia testnet** | จารุกิตติ์ |
| 4 | Smart Contract ออกแบบอย่างไร | Roles/State/Events, กันชิปซ้ำ, โอนสองฝ่าย, freeze ข้อพิพาท, 2 ใน 3 | จารุกิตติ์ |
| 5 | Architecture ภาพรวม | Web (React) ↔ API (Express+Prisma) ↔ Sepolia / MetaMask · indexer · รูปจาก docs/architecture | ฆนาการ |
| 6 | ข้อมูลและความเป็นส่วนตัว | digest+nonce, HMAC chip token, EIP-4361 auth — "0 ข้อมูลส่วนตัวบน chain" | ฆนาการ |
| 7 | สาธิต: Owner | ลงทะเบียน → บัตร v1 → QR (สด หรือ clip) | นรวัฒน์ |
| 8 | สาธิต: โอน + QR สาธารณะ | สองฝ่ายยอมรับ, บัตรเปลี่ยนรุ่น, สแกน QR ไม่มี wallet | นรวัฒน์ |
| 9 | สาธิต: Vet/Admin + ข้อพิพาท | คิวรับรอง, freeze, กรรมการโหวต 2/3 | รัตนพล |
| 10 | ผลการทดสอบ | stat block 116 เทสต์ (30/41/31/14) + ตารางสถานการณ์กันโกงที่พิสูจน์แล้ว | รัตนพล |
| 11 | ข้อจำกัด + อนาคต | §10/§11 — โชว์ความซื่อสัตย์ทางวิชาการ (ให้คะแนนเรื่อง scope control) | รัตนพล |
| 12 | สรุป + ลิงก์ | Etherscan address, GitHub repo, ขอบคุณ | ทั้งทีม |

> กฎการออกแบบของทีม: ใช้ **icon SVG ไม่ใช่ emoji** ทุกตำแหน่ง (มาตรฐานเดียวกับเว็บ)

---

# โครง Poster Infographic A0 (841 × 1189 มม. แนวตั้ง)

## ผัง 7 โซน (บน → ล่าง)

```
┌─────────────────────────────────────────────┐
│ ①  HEADER (15%): โลโก้ + PetChain + tagline │
│    + ชื่อสมาชิก 4 คน + สถาบัน               │
├─────────────────────────────────────────────┤
│ ②  PROBLEM vs SOLUTION (15%)                │
│    ซ้าย: ปัญหา 5 ข้อ (icon แดง)              │
│    ขวา: จุดขาย 6 ข้อ (icon เขียว)            │
├─────────────────────────────────────────────┤
│ ③  ARCHITECTURE (20%) — รูปใหญ่กลางแผ่น      │
│    Owner/Vet/Admin → Web React → API        │
│    → Sepolia chain (contract address)       │
├─────────────────────────────────────────────┤
│ ④  FLOW TIMELINE (20%) — 3 แถว              │
│    ลงทะเบียน→บัตร | โอนสองฝ่าย | ข้อพิพาท 2/3│
├─────────────────────────────────────────────┤
│ ⑤  KEY NUMBERS (15%) — stat block ใหญ่ 4 ก้อน│
│    116 tests · 2/3 committee · 0 PII on-chain│
│    · 1 chip = 1 registry                     │
├─────────────────────────────────────────────┤
│ ⑥  SECURITY & PRIVACY (10%)                 │
│    digest+nonce · HMAC token · EIP-4361     │
├─────────────────────────────────────────────┤
│ ⑦  FOOTER (5%): QR → Etherscan contract     │
│    + QR → GitHub repo + ข้อจำกัด 1 บรรทัด    │
└─────────────────────────────────────────────┘
```

## เคล็ดระดับ A0

- **อ่านได้จากระยะ 2 ม.:** หัวข้อหลัก ≥ 72pt, เนื้อหา ≥ 28pt, เลข stat block ยิ่งใหญ่ (≥120pt)
- อย่าเกิน **60 คำต่อโซน** — poster คือ infographic ไม่ใช่เอกสาร
- ทำ 2 QR ตอนท้าย: (1) `https://sepolia.etherscan.io/address/0xc6438e2b813b70e7a453b516b16a8d227409d41a` (2) GitHub `0xCryptozDev/petchain`
- ใช้ palette เดียวกับเว็บ (Warm Care — ดู DESIGN.md/design tokens) ให้งานดูเป็นชุดเดียวกัน
- รูป architecture วาดใหม่แบบ infographic ใหญ่ ๆ ไม่ก๊อบ ERD — สำหรับ ERD/state diagram ให้ทำ QR ไปดูใน docs แทน

## รูปที่หยิบใช้ได้จาก repo ตอนนี้

- Architecture / ERD / State diagram → [docs/](../docs/)
- ภาพหน้าจอจริง → รันเว็บแล้วกด Print/Screenshot (Home, Owner dashboard, บัตร, QR verify, Vet queue, Admin dispute)
- ผลเทสต์จริง → `npm test` ใน test/contracts, server, web แล้ว screenshot ผลรัน
- Etherscan tx จริง → address `0xc6438e2b813b70e7a453b516b16a8d227409d41a`

> ⚠️ ก่อนนำเสนอ: อัปเดต README ส่วน "สถานะปัจจุบัน: skeleton" ให้เป็น "deployed + 116 tests" — อย่าอ้างสถานะเก่าในสไลด์
