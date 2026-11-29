# Decision: ข้อจำกัดที่ต้องยอมรับก่อน deploy PetChain.sol บน Sepolia

**วันที่:** 2026-11-30
**ผู้ตัดสินใจ:** Coordinator (จาก findings ของ cryptoz-review + cryptoz-test)
**สถานะ:** Accepted (prototype/MVP — ห้ามนำขึ้น mainnet ภายใต้ข้อจำกัดเหล่านี้)

## 1. Dispute ซ้อน ≥2 เรื่อง resolve ตามลำดับรับเรื่อง → ทะเบียน lock โอนถาวร
- สาเหตุ: `prevOwnership` ของเรื่องที่รับตอนทะเบียนเป็น Disputed จะจดค่า Disputed และถูกคืนเมื่อ resolve เป็นเรื่องสุดท้าย — ไม่มี path บน chain แก้คืน (`verifyOwnership` revert เมื่อ Disputed)
- **แนวปฏิบัติชั่วคราว:** Reviewer resolve ด้วย **ลำดับย้อนกลับ (เรื่องท้ายก่อนเรื่องแรก)** — พิสูจน์แล้วว่าได้ผลถูกต้อง (PetChain.sol:374–386)
- **แก้ถาวร (ถ้าต่อยอด):** per-pet active-dispute counter (O(1)) และคืน prevOwnership ของเรื่องแรกสุดเมื่อ counter ถึง 0

## 2. Gas DoS ผ่าน openDispute (O(disputeCount) ต่อการ resolve)
- `openDispute` ไม่จำกัดจำนวนต่อ pet และ `_hasActiveDispute` วนทุก dispute ในระบบ — ผู้โจมตีเปิด dispute หลายพันเรื่องเพื่อแพงาน `executeResolution` ได้ (~7,000+ เรื่องก่อนชน block gas limit โดยประมาณ)
- ยอมรับได้เฉพาะ Sepolia prototype (กรรมการเป็นทีม) — **blocker บน mainnet** ต้องแก้เป็น per-pet counter ก่อน

## 3. ข้อจำกัดอื่นที่จดไว้ (ไม่ block การใช้งาน MVP)
- Frontend: `admin/transaction.js` + ฟอนต์ยังอยู่ใต้ `features/admin` — Owner ข้าม boundary เรียกใช้ (PR ถัดไปควรย้ายไป `features/shared`)
- Frontend: Owner scan event ไม่มี pagination (MVP พอ); registerPet/openDispute ใช้จริงต้องรอ API `/auth/*`, `/pets`, `/disputes` (backend merge แล้วจะใช้ได้)
- Backend: migration SQL ยังไม่เคยรันกับ postgres จริง (สร้างจาก `prisma migrate diff`) — ต้องทดสอบ `db:migrate` ครั้งแรกตอนตั้ง postgres จริง; indexer ยังไม่มี cron loop (เรียก `indexer.sync()` / ที่ `/transactions/:hash`)
- Playwright browser E2E ยังไม่ได้รัน (ไม่มี browser binaries ในเครื่อง) — node --test ครอบแทนในรอบนี้

## เงื่อนไขก่อน deploy Sepolia (สาย jarukit)
1. เทสต์ harness ผ่านครบ (EDGE-E1b รวมอยู่ด้วย)
2. ผู้ใช้เตรียม wallet + private key ที่มี Sepolia ETH — deploy เป็นงานเสี่ยงสูง ต้องขออนุมิติผู้ใช้ทุกครั้ง
3. deploy แล้ว verify Etherscan + อัปเดต CONTRACT_ADDRESS ใน .env ทุกมุม (web, server)
