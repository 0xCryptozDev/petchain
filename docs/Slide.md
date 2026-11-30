# PetChain — ข้อมูลสำหรับทำ Slide Presentation

> เอกสารนี้คือชุดข้อมูลจริงของโปรเจกต์สำหรับผู้ออกแบบสไลด์ ทุกตัวเลขมาจาก repo และผลทดสอบจริง — ห้ามเพิ่มฟีเจอร์/ตัวเลขที่ไม่มีในนี้
> จัดทำ: 2026-11-30 · ภาษาที่ใช้: ไทย

## 1. ข้อมูลพื้นฐาน

- **ชื่อโปรเจกต์:** PetChain — Blockchain Pet Identity & Ownership Registry
- **Tagline:** "ทะเบียน + บัตรดิจิทัลสัตว์เลี้ยงบน Ethereum Sepolia — ตรวจสอบได้ โอนได้ ห้ามโกง"
- **ลักษณะงาน:** ต้นแบบนักศึกษา (prototype) รันบน Sepolia testnet — ไม่ใช่ระบบ production
- **มหาวิทยาลัย:** [ชื่อมหาวิทยาลัย] · **คณะ:** [ชื่อคณะ] · **สาขา:** [ชื่อสาขา]
- **Contract address (deploy จริง):** `0xc6438e2b813b70e7a453b516b16a8d227409d41a` (Sepolia, chain ID 11155111)
- **GitHub:** 0xCryptozDev/petchain

## 2. ปัญหา (5 ข้อ)

1. ทะเบียนสัตว์อยู่กับฐานข้อมูลศูนย์เดียว ไม่โปร่งใส ตรวจสอบจากภายนอกไม่ได้
2. รับรองไมโครชิปซ้ำได้ — ชิปเดียวผูกหลายทะเบียน/หลายเจ้าของ
3. โอนทะเบียนโดยไม่ยินยอมเจ้าของเดิม (ขายตัดต่อ/ขโมยแล้วอ้างสิทธิ์)
4. ข้อพิพาทเรื่องเจ้าของไม่มีกลไกตัดสินที่โปร่งใสและบันทึกผลถาวร
5. สัตว์หายแล้วคนที่เจอเช็คเจ้าของตัวจริงไม่ได้

## 3. จุดขาย / ทางออก (6 ข้อ)

1. ทะเบียน + บัตรดิจิทัลบน blockchain — ตรวจย้อนหลังได้ตลอด
2. กันชิปซ้ำ — chip token ผูกได้ 1 ทะเบียน (unique binding, พยายามซ้ำระบบปฏิเสธ)
3. รับรอง 2 ชั้น — Vet รับรองตัวสัตว์ (ชิป) + Reviewer รับรองเจ้าของ (หลักฐาน) ครบทั้งคู่ถึงออกบัตรได้
4. โอนสองฝ่าย — เจ้าของขอ + ผู้รับกดรับ มี expiry/ยกเลิก บัตรเปลี่ยนรุ่น (v1→v2) ทุกครั้งที่โอน
5. ข้อพิพาทมีกระบวนการ — รับเรื่อง → freeze ทะเบียน → กรรมการเสนอผล → อนุมัติ 2 ใน 3 ถึง execute
6. QR สาธารณะ — คนทั่วไปสแกนดูสถานะบัตรได้ ไม่ต้องมี wallet

## 4. ตัวเลขสำคัญ (stat)

| ตัวเลข | ความหมาย |
|---|---|
| **116** | เทสต์ผ่านหมด = contract 30 + API 41 + web 31 + E2E 14 |
| **2/3** | กรรมการ 3 คน ต้องอนุมัติ 2 คนถึงตัดสิน/เปลี่ยนคณะกรรมการได้ |
| **0** | ข้อมูลส่วนตัวบน chain — เก็บ digest + nonce เท่านั้น |
| **1:1** | 1 chip token ผูก 1 ทะเบียน |
| **7 วัน** | อายุ proposal ของกรรมการ (PROPOSAL_TTL) |
| **15,119 bytes** | ขนาด bytecode (ต่ำกว่าขีดจำกัด chain 24,576 bytes) |

- Contract: Solidity **0.8.28** + OpenZeppelin **AccessControl** · optimizer 200 runs
- ผ่านกรณีทดสอบกันโกง: ชิปซ้ำ, โหวตซ้ำ, โอนโดยไม่ใช่เจ้าของ, รับรองโดยไม่มีสิทธิ์, โอนระหว่างข้อพิพาท, โอนหมดอายุ

## 5. บทบาทในระบบ

| บทบาท | ทำอะไรได้ |
|---|---|
| Owner | ลงทะเบียน, ขอโอน/รับโอน/ยกเลิก, แจ้งหาย/พบตัว, ยื่นข้อพิพาท |
| Vet | รับรองตัวสัตว์ + ผูก chip token (กันซ้ำ), ช่วยแจ้งพบตัว |
| Reviewer (Admin) | รับรองเจ้าของ, ออกบัตร, คัดกรองข้อพิพาท, ระงับทะเบียน |
| Committee ×3 | เสนอ/อนุมัติผลตัดสินและการเพิกถอน — ต้องได้ 2 ใน 3 |
| ประชาชน | สแกน QR ดูสถานะบัตร: Valid / Suspended / Revoked / รุ่นเก่า — ไม่ต้องมี wallet |

## 6. Flow หลัก 3 เส้นทาง

1. **ลงทะเบียน → ออกบัตร:** Owner ลงทะเบียน (Pending) → Vet รับรองชิป (กันซ้ำ) → Reviewer รับรองเจ้าของ → ออกบัตร Active v1
2. **โอนสองฝ่าย:** เจ้าของขอโอน (ตั้ง expiry) → ผู้รับกดรับ → เปลี่ยนเจ้าของ + บัตรเป็นรุ่น v2 (รุ่นเก่า Superseded อัตโนมัติ)
3. **ข้อพิพาท:** ยื่นเรื่อง (ยังไม่ freeze กันกลั่นแกล้ง) → Reviewer รับเรื่อง → ทะเบียน freeze โอนไม่ได้ → กรรมการเสนอผล (RejectClaim / ChangeHolder / MarkUnresolved) → อนุมัติ 2 ใน 3 → ตัดสิน + ปลด freeze

## 7. ความปลอดภัย & ความเป็นส่วนตัว

- ไม่มี PII บน chain — เลขชิปดิบ/ชื่อ/ที่อยู่/เอกสาร ห้ามขึ้น chain หรือ events ใช้ `bytes32` digest + nonce
- chip token เป็น **HMAC จาก backend** ไม่ใช่เลขชิปจริง
- Role-based access ด้วย OpenZeppelin AccessControl (ผู้ไม่มีสิทธิ์เรียกไม่ได้ทุกฟังก์ชัน)
- Auth ฝั่ง API: **EIP-4361 Sign-In with Ethereum** — nonce ใช้ครั้งเดียว, session hash, CSRF protection
- กัน replay/double vote — proposalId ผูก nonce, โหวตซ้ำ revert, โหวตเดียวไม่ execute
- กันกลั่นแกล้ง — openDispute ไม่ freeze ทันที ต้องมี Reviewer คัดกรอง
- Event indexer แบบ idempotent + reorg handling — ตรวจ receipt จาก chain จริงก่อนยอมรับ

## 8. Tech Stack

| ชั้น | เทคโนโลยี |
|---|---|
| Smart Contract | Solidity 0.8.28 + OpenZeppelin AccessControl · compile/deploy ผ่าน Remix IDE |
| Network | Ethereum Sepolia (chain ID 11155111) · MetaMask · Sepolia Etherscan |
| Backend | Node.js + Express + Prisma + PostgreSQL · EIP-4361 auth · Sepolia RPC indexer |
| Frontend | React + Vite + Tailwind CSS + ethers v6 + react-router · QR สาธารณะ |
| Testing | solc-js + local EVM harness · node --test · git branch per role + PR review |

## 9. ทีม 4 คน + การแบ่งพูด

| สมาชิก | บทบาท | พูดสไลด์ |
|---|---|---|
| จารุกิตติ์ (jarukit) | Blockchain Developer — contract, deploy, contract tests, ค้นพบ+แก้ edge case dispute ซ้อน | 2–4 |
| ฆนาการ (kanakarn) | Backend Developer — API ครบ, EIP-4361 auth, chip HMAC, indexer idempotent+reorg | 5–6 |
| นรวัฒน์ (norawat) | Owner & Public Frontend — dashboard, QR verify, โหมดสาธิตทั้งเว็บ | 7–8 |
| รัตนพล (rattanapon) | Vet/Admin Frontend & QA — Vet/Admin pages, E2E, test matrix | 9–11 |

Workflow ทีม: แยก branch รายคน → PR เข้า `develop` → สมาชิกรีวิว ≥1 คน → merge

## 10. Demo เส้นทางสาธิต (3 นาที)

1. Owner A ลงทะเบียน → สถานะ Pending
2. Vet ตรวจชิป+ผูก token → Reviewer รับรองเจ้าของ → ออกบัตร v1 (Active)
3. พยายามผูกชิปเดิมกับทะเบียนอื่น → **ระบบปฏิเสธ** (จุดขาย)
4. สแกน QR ด้วยมือถือ (ไม่มี wallet) → สถานะ Valid
5. Owner A ขอโอน → Owner B รับ → บัตร v2
6. ยื่นข้อพิพาท → freeze → กรรมการ 2 คนอนุมัติผล → ปลด freeze

(ระบบมีโหมดสาธิตในเว็บ รันได้ทุก flow โดยไม่ต้องต่อ chain — ใช้สำรองเวลาเครือข่ายมีปัญหา)

## 11. ข้อจำกัดต้นแบบ (ต้องระบุ ห้ามอ้างเกินจริง)

- รันบน Sepolia testnet เท่านั้น
- ข้อพิพาทซ้อน ≥2 เรื่องต่อทะเบียน: ตัดสินตามลำดับรับเรื่องแบบย้อนกลับ (แนวปฏิบัติชั่วคราว มีผลทดสอบรองรับ)
- ยังไม่จำกัดจำนวน dispute ต่อทะเบียน (ต้องแก้ก่อนขึ้น mainnet)
- Backend ยังไม่มี cron indexer + postgres production migration

## 12. อนาคต (Future Work)

- per-pet dispute counter (แก้ dispute ซ้อน + gas DoS) — ปูทางขึ้น mainnet
- cron indexer · rate limit · postgres production
- Playwright browser E2E
- ระบบแจ้งเตือนสัตว์หาย เชื่อมศูนย์รับเลี้ยง

## 13. โครงสไลด์ 12 แผ่น (ตารางเนื้อหาต่อแผ่น)

| # | หัวข้อ | เนื้อหาที่ใส่ | ผู้พูด |
|---|---|---|---|
| 1 | ชื่อโปรเจกต์ | ชื่อ + tagline + มหาวิทยาลัย/คณะ + สมาชิก 4 คน | จารุกิตติ์ |
| 2 | ปัญหา | §2 ทั้ง 5 ข้อ เน้น "ชิปซ้ำ" + "โอนโดยไม่ยินยอม" | จารุกิตติ์ |
| 3 | ทำไมต้อง Blockchain | โปร่งใส, immutable audit trail, ไม่พึ่งศูนย์เดียว (ย้ำ: Sepolia testnet) | จารุกิตติ์ |
| 4 | ออกแบบ Smart Contract | Roles, state machine, กันชิปซ้ำ, โอนสองฝ่าย, freeze, 2 ใน 3 | จารุกิตติ์ |
| 5 | Architecture | ผู้ใช้ → Web React → API Express+Prisma → Sepolia · MetaMask · indexer | ฆนาการ |
| 6 | ข้อมูล+ความเป็นส่วนตัว | digest+nonce, HMAC token, EIP-4361 — จุดเด่น "0 PII บน chain" | ฆนาการ |
| 7 | Demo: Owner | ลงทะเบียน → รับรอง 2 ชั้น → บัตร v1 (เว้นที่ใส่ screenshot) | นรวัฒน์ |
| 8 | Demo: โอน + QR | สองฝ่ายยอมรับ, บัตร v2, สแกน QR ไม่มี wallet (เว้นที่ใส่ screenshot) | นรวัฒน์ |
| 9 | Demo: Vet/Admin + ข้อพิพาท | คิวรับรอง, freeze, โหวต 2/3 (เว้นที่ใส่ screenshot) | รัตนพล |
| 10 | ผลการทดสอบ | stat 116 เทสต์ (30/41/31/14) + กรณีกันโกงที่พิสูจน์แล้ว | รัตนพล |
| 11 | ข้อจำกัด + อนาคต | §11 + §12 | รัตนพล |
| 12 | สรุป | สรุปจุดขายสั้น + Etherscan/GitHub link + ขอบคุณ | ทั้งทีม |

## 14. แนวทางดีไซน์

- ธีมสี **Warm Care** — โทนอบอุ่น (ส้มอำพัน/ครีม/น้ำตาล) สไตล์ "ทะเบียนราชการผสม fintech" (ตรงกับเว็บของโปรเจกต์)
- **ใช้ icon SVG/เวกเตอร์เท่านั้น — ห้ามใช้ emoji** ทุกตำแหน่ง
- ตัวเลข stat ให้เด่นใหญ่ · สไลด์ละไม่เกิน ~40 คำ
- ทุกสไลด์มีเลขหน้า + ชื่อผู้พูดมุมล่าง
- สไลด์ 7–9 เว้นที่ว่างใส่ screenshot หน้าเว็บจริง (Home / Owner dashboard / บัตร+QR / Vet queue / Admin dispute)
