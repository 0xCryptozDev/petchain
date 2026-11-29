# deployments/

ที่เก็บ **deployment manifest** — บันทึกผล deploy จริงบน Sepolia เท่านั้น

## กติกา

- ค่าทุกตัวใน manifest ต้องมาจากธุกรรมจริง — **ห้ามเดาหรือสร้าง address/hash ขึ้นเอง**
  (Team.md §13: "ไม่สร้าง hash จำลองเพื่ออ้างผล")
- ไฟล์หลักที่ deploy script เขียน: `sepolia.json` (สร้างอัตโนมัติโดย `scripts/deploy-sepolia.mjs`)
  — หากต้องการ snapshot ประวัติ ให้ copy เป็น `sepolia-YYYYMMDD.json`
- หลัง deploy ให้อัปเดต manifest แล้วแจ้งทีม — การทำ backend/frontend ใช้ค่าจาก
  manifest เดียวกัน **ไม่ hardcode address สมมติ** ใน backend หรือ frontend
- ไฟล์ template: `deployment-manifest.template.json`

## ลิงก์ที่ต้องแนบ (Project.md §17.4)

- Contract: `https://sepolia.etherscan.io/address/{contractAddress}#code`
- Deployment tx: `https://sepolia.etherscan.io/tx/{txHash}`

---

# วิธี deploy PetChain.sol ขึ้น Sepolia (คำสั่งเดียวจบ)

Script: `scripts/deploy-sepolia.mjs` (compile สดด้วย solc-js + viem — ใช้ dependencies
ที่ติดตั้งอยู่แล้วใน `test/contracts/node_modules` ไม่ต้อง install เพิ่ม)

## ขั้นที่ 0 — เตรียม wallet

1. สร้าง wallet แยก **เฉพาะงาน deploy** (ไม่ใช่ wallet หลักที่เก็บ asset จริง)
   - MetaMask → Create Account ใหม่, หรือ `cast wallet new` (foundry), หรือ wallet อื่นที่ export private key ได้
2. เติม Sepolia ETH — script ต้องการสูงสุดไม่เกิน **~0.7 ETH** ในกรณี gas แพงมาก
   (gas estimate จริงจาก node ณ วันที่ 2026-11-30 = 22,823,974 gas; ที่ 2 gwei ≈ 0.046 ETH,
   ที่ 30 gwei ≈ 0.68 ETH) — **แนะนำเติม ≥ 0.1 ETH** เผื่อค่า gas + บัญชีจริงต้องเตรียม ETH สำหรับทำธุรกรรมหลัง deploy ด้วย
   - Faucet ที่ใช้ได้ (ต้องมีบัญชี mainnet ที่มีประวัติธุรกรรมบาง faucet จึงจ่าย):
     - https://sepoliafaucet.com (Alchemy — ต้องมีบัญชี Alchemy)
     - https://faucets.chain.link/sepolia (Chainlink)
     - https://faucet.sepolia.dev หรือขอใน group chat ทีม (คนที่มี ETH เหลือ ส่งต่อกันได้)
3. ดึง private key ออกมา (MetaMask: Account details → Export Private Key)

## ขั้นที่ 1 — ตั้ง env ผ่าน `.env` เท่านั้น

⚠️ **ห้าม paste private key ใน terminal โดยตรง (ติด shell history) และห้ามส่ง key ในแชท/อีเมล/PR ทุกกรณี**
ไฟล์ `.env` ถูก `.gitignore` ครอบอยู่แล้ว — ห้าม commit

สร้าง/แก้ไขไฟล์ `.env` ที่ root ของ repo ใส่ 3 บรรทัด:

```
DEPLOYER_PRIVATE_KEY=0x<private key 64 hex ของ wallet deployer>
COMMITTEE_ADDRESSES=0xAAA...,0xBBB...,0xCCC...   # address คณะกรรมการ 3 คน (ไม่ซ้ำกัน)
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com   # หรือ RPC ส่วนตัว (Alchemy/Infura)
```

## ขั้นที่ 2 — ทดสอบด้วย dry-run ก่อนเสมอ (ไม่ส่ง tx จริง, ไม่ต้องมี key)

```bash
node scripts/deploy-sepolia.mjs --dry-run
```

script จะ: compile PetChain.sol → เชื่อม RPC → ตรวจ chainId = 11155111 → estimate gas
จาก node จริง — ไม่มี transaction ถูกส่ง และไม่เขียน manifest

## ขั้นที่ 3 — deploy จริง (ต้องได้อนุมัติผู้ใช้ก่อน — ดู .cryptoz/decisions/2026-11-30-predeploy-limitations.md)

```bash
# โหลดค่าจาก .env แล้วรัน (ตัวอย่างสำหรับ bash)
set -a; source .env; set +a
node scripts/deploy-sepolia.mjs
```

script จะทำตามลำดับ: compile → ตรวจ chainId/balance (ถ้า balance < ค่า gas+10% buffer จะหยุดก่อนส่ง) →
ส่ง tx → รอ 2 confirmations → ตรวจ `eth_getCode` ไม่ว่าง → เรียก `PROPOSAL_TTL()` และ
`APPROVALS_REQUIRED()` ยืนยันว่า contract ตอบสนองถูกต้อง → เขียน `deployments/sepolia.json`
ค่าทั้งหมด (address, tx hash, block, gasUsed, chainId) มาจาก receipt จริง

## ขั้นที่ 4 — หลัง deploy

1. Verify Etherscan (`https://sepolia.etherscan.io/address/<contract>#code`) — ใช้ source จาก
   `contracts/PetChain.sol` + `@openzeppelin/contracts@5.1.0`, solc 0.8.28, optimizer 200 runs,
   evmVersion paris, constructor arg = `COMMITTEE_ADDRESSES` ที่ใช้ตอน deploy
2. อัปเดต `CONTRACT_ADDRESS` ใน `.env` ของ `web/` และ `server/` ทุกจุด
3. แจ้งทีมใน group chat พร้อมลิงก์ etherscan ของ contract + tx

## ข้อจำกัดหลัง deploy (อ่านก่อนใช้งานจริง)

ดูฉบับเต็มที่ `.cryptoz/decisions/2026-11-30-predeploy-limitations.md` — สรุปสิ่งที่กระทบการใช้งาน:

- **resolve dispute ต้องทำลำดับย้อนกลับ (เรื่องท้าย resolve ก่อนเรื่องแรก)** — เมื่อมี dispute
  ซ้อน ≥2 เรื่องบนทะเบียนเดียวกัน หาก resolve ตามลำดับรับเรื่อง ทะเบียนจะ lock โอนถาวร
  (ไม่มี path บน chain แก้คืน) — Reviewer ต้อง resolve เรื่องที่รับท้ายสุดก่อนเสมอ
- `openDispute` ไม่จำกัดจำนวนต่อ pet — ใครก็เปิด dispute ได้เรื่อย ๆ และ resolve แต่ละครั้ง
  วนทุก dispute ในระบบ (~7,000+ เรื่องจะชน block gas limit) — prototype ยอมรับได้ แต่
  ห้ามนำขึ้น mainnet ภายใต้ข้อจำกัดนี้
- เมื่อ deploy แล้ว **ไม่มีทางแก้ contract** — ถ้าเจอบั๊กต้อง deploy ใหม่ทั้งทะเบียน
  (ทะเบียนสัตว์เลี้ยงที่จดไว้บน contract เก่าจะไม่ย้ายไป contract ใหม่อัตโนมัติ)
