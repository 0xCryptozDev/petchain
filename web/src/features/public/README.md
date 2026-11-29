# features/public — สาธารณะโดยนรวัฒน์ (branch `norawat/owner-public`)

หน้าสาธารณะ `/verify` — ตรวจสถานะบัตรจาก QR **โดยไม่ต้องมี MetaMask**
อ่านสถานะผ่าน public RPC (`VITE_RPC_URL` หรือค่า default ใน `features/shared/wallet.js`)

## โครงไฟล์
- `VerifyPage.jsx` — หน้าตรวจบัตร (กรอกรหัส / ลิงก์ QR, ตรวจอัตโนมัติเมื่อเปิดจาก QR)
- `verify-token.js` — pure: แยกวิเคราะห์ token/URL (`pet` + `v`) — มี node --test ครอบ
- `public-service.js` — อ่าน `getCardStatus`/`getPet` ด้วย `JsonRpcProvider` ABI ขั้นต่ำ

## ข้อมูลที่แสดง (ขั้นต่ำ ไม่มีข้อมูลส่วนตัว)
สถานะบัตร Valid/Suspended/Revoked/ยังไม่ออกบัตร, รุ่นบัตร, สถานะทะเบียน, สัตว์หาย, การยืนยันตัวสัตว์
**ไม่แสดง** wallet ผู้ถือทะเบียน ชื่อ หรือเลขชิป — QR ที่คัดลอกได้ไม่ใช่หลักฐานว่าตัวสัตว์ตรงกับทะเบียน
(หน้าแรก Home อยู่ใน `web/src/App.jsx` ตาม Project.md §12)
