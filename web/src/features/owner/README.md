# features/owner — เจ้าของโดยนรวัฒน์ (branch `norawat/owner-public`)

ทะเบียนของฉัน (Owner dashboard) — เชื่อมเป็น route `/owner` ของ web หลัก (react-router)
อ่านทะเบียนจาก Chain ตรงผ่าน ethers (pattern เดียวกับ `features/admin`) ไม่ผ่าน Backend เพื่อคำนวณสถานะ

## โครงไฟล์
- `OwnerApp.jsx` — layout + session + คิวยืนยันก่อนลงนาม (route `/owner/*`)
- `OwnerPages.jsx` — สัตว์ของฉัน, ยื่นลงทะเบียน, รายละเอียดทะเบียน (โอน/สัตว์หาย/ข้อพิพาท), ข้อพิพาทของฉัน
- `TxFlow.jsx` — แถบสถานะธุรกรรม (2 confirmations) + กล่องยืนยันก่อนลงนาม
- `live.js` — บริการเชื่อมจริง: ค้นทะเบียนจาก event `PetRegistered`/`TransferAccepted` ตั้งแต่ `VITE_DEPLOYMENT_BLOCK`, ตรวจสิทธิ์ holder ก่อน sign ทุกครั้ง, `staticCall` simulate ก่อนเปิด Wallet
- `demo.js` — โหมดสาธิต in-memory (`/owner?demo=1`) รูปร่างข้อมูลตรงกับ live.js
- `owner-abi.js` — ABI ย่อยฝั่ง Owner ยอดจาก `contracts/PetChain.sol`

## ธุรกรรมที่ผู้ใช้ลงนามเอง
`registerPet`* , `requestTransfer`, `acceptTransfer`, `cancelTransfer`, `reportMissing`, `reportFound`, `openDispute`*
(* `registerPet`/`openDispute` ต้องให้ API ออก `profileDigest`/`evidenceDigest` ผ่าน `POST /pets` และ `POST /disputes` ก่อน — API success ≠ tx success และ frontend ไม่แต่ง digest เอง)

## ข้อจำกัด
- Contract ไม่มีวิธี enum ทะเบียนตามเจ้าของ จึงค้นจาก event ทั้งช่วง deployment — เหมาะกับขนาด MVP
- ชื่อ/โปรไฟล์สัตว์เก็บ off-chain หน้านี้แสดงเฉพาะข้อมูลบน Chain (PC ID, สถานะ, รุ่นบัตร, wallet ผู้ถือ)

UI ครอบคลุมสถานะ: pending, rejected, suspended, expired, wrong network, failed transaction
