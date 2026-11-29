# Deploy UI — deploy PetChain ด้วย MetaMask (หน้าเว็บ)

สถานะ: หน้า `/deploy` + การ์ดเชื่อม MetaMask บนหน้าแรก พร้อมใช้ — ผ่าน `vite build` (smoke-dist รวม) และ `node --test` จริง (2026-11-30) ทั้งหมดยืนยันด้วย **extension MetaMask เท่านั้น — ไม่มี private key ในโค้ด/สคริปต์ฝั่ง web ทุกกรณี**

## ใครใช้หน้าไหน

| ทาง | ใคร | เครื่องมือ |
|---|---|---|
| หน้าเว็บ `/deploy` | ผู้ดูแลระบบ/ทีม (ติดป้ายชัดบนหน้า) | Browser + extension MetaMask — ยืนยันด้วยการกดปุ่มใน popup |
| CLI `scripts/deploy-sepolia.mjs` (DevOps) | ผู้ดูแล deployment | Node + `DEPLOYER_PRIVATE_KEY` ใน env — มี `--dry-run` ไม่ต้องมี key |

## ความต้องการก่อน deploy (หน้าเว็บ)

1. **Browser มี extension MetaMask** — หน้าเว็บเรียก `eth_requestAccounts` ผ่าน shared wallet adapter (`web/src/features/shared/wallet.js`) ทุกอย่างลงนามใน extension
2. **Sepolia ETH พอสำหรับค่า gas** — ธุรกรรม deploy ใช้ gas **22,823,974 units** (วัดจริงจาก CLI ฝั่ง DevOps):
   - gas 2 gwei ≈ **0.046 ETH**, gas 30 gwei (ช่วง spike) ≈ **0.68 ETH**
   - เกณฑ์บนหน้าเว็บ = ยอด wallet ต้องผ่าน **ค่าประมาณการจาก RPC จริง** (`estimateGas` × `maxFeePerGas` +20% buffer) หรือ floor 0.05 ETH อันที่สูงกว่า — ตัวเลขประมาณการแสดงใน checklist ก่อนกด
   - **แนะนำเติม ≥ 0.1 ETH**: 0.098 ETH พอเมื่อ gas price ≤ ~4.29 gwei — Sepolia ปกติ (0.1–2 gwei) พอ ช่วง spike ไม่พอ
   - faucet ที่ใช้ได้: [Google Cloud Web3 faucet](https://cloud.google.com/application/web3-faucet/ethereum/sepolia) (ต้อง login Google, จำกัดจำนวน/วัน), [Alchemy Sepolia faucet](https://www.alchemy.com/faucets/ethereum-sepolia) (ต้องมี Alchemy account), [sepolia-faucet.pk910.de PoW faucet](https://sepolia-faucet.pk910.de) (ขุดรอรับ ไม่ต้องมี account)
3. **ที่อยู่กรรมการ 3 คน** — constructor ของ PetChain คือ `constructor(address[3] _committee)`: ห้ามเป็นศูนย์ ห้ามซ้ำ และ **แก้ทีหลังต้องผ่าน governance** ทั้งระบบ ผู้ deploy ได้ `DEFAULT_ADMIN_ROLE` + `ADMIN_ROLE` อัตโนมัติ

## ขั้นตอนบนหน้าเว็บ (ทีละขั้น)

1. เปิด `/deploy` (เมนู "Deploy (ผู้ดูแล)") — ขั้นที่ 1 กดปุ่ม **เชื่อม MetaMask** (มี icon fox ของ MetaMask นำหน้า — โปรเจกต์ใช้ inline SVG icon ใน `web/src/features/shared/icons.jsx` แทน emoji) → popup ของ MetaMask ให้กดเชื่อม → ถ้ายังไม่อยู่ Sepolia adapter จะขอเปลี่ยนเครือข่ายให้เอง (ถ้า wallet ไม่มี Sepolia จะเสนอเพิ่มด้วย RPC สาธารณะ) จากนั้นหน้าแสดง address ย่อ, เครือข่าย และ **ยอด ETH จริง**
2. ขั้นที่ 2 กรอก **ที่อยู่กรรมการ 3 คน** — ใต้ช่องแสดง address แบบ checksummed + ย่อ (`0x1234…abcd`) ให้เช็คก่อนกด; ช่องใด format ผิด/ซ้ำ/ศูนย์ ระบบแจ้งทันทีและปุ่ม deploy ยังล็อกอยู่
3. ขั้นที่ 3 รายการตรวจสอบ 5 ข้อ (wallet, เครือข่าย, ETH ≥ 0.001, artifact, กรรมการ) ต้องขึ้น ✓ ครบ จึงกด **Deploy ด้วย MetaMask** ได้
4. MetaMask popup เปิดขึ้นมาให้ยืนยันธุรกรรม (`to` ไม่ระบุ = สร้าง contract, `data` = bytecode + encoded กรรมการ) — **การกดปุ่มบนหน้าเว็บยังไม่ส่งธุรกรรมจนกว่าจะกดยืนยันใน popup**
5. หลังยืนยัน: แสดง **tx hash ทันที** พร้อมลิงก์ Etherscan (`https://sepolia.etherscan.io/tx/<hash>`) และสถานะ "รอ receipt (1 confirmation)" (`tx.wait(1)`)
6. receipt มาและ `status === 1` → หา contract address จาก receipt (`receipt.contractAddress` ถ้า RPC ให้มา, ไม่มีใช้ CREATE address จาก `from + nonce`) → แสดง address พร้อมปุ่มคัดลอก + ลิงก์ `/address/<addr>`; **ไม่มี receipt = ไม่แสดง address เด็ดขาด** (ผู้ใช้กด reject / tx fail จะเห็นข้อความ error จาก `mapWalletError` เท่านั้น)
7. นำ address ไปใส่ **deployment manifest** (`VITE_CONTRACT_ADDRESS`, และ `VITE_DEPLOYMENT_BLOCK` สำหรับหน้า Owner) — จนกว่าจะตั้งค่า หน้า Owner/Admin ยังใช้งานจริงไม่ได้

State machine ของหน้า (`web/src/features/deploy/deploy-core.js`):
`idle → connecting → ready → validate-committee → waiting-sign → pending → confirmed` หรือแยกไป `failed` (กดใหม่ได้ผ่าน `ready`) — ทุก transition ถูกบังคับด้วย `canDeployTransition` และเทสต์ครบใน `web/test/deploy-core.test.js`

## artifact.json — compile ล่วงหน้า ห้าม compile ใน browser

```powershell
# จาก root ของ repo (ต้อง npm ci ที่ test/contracts/ ก่อน — ใช้ solc-js + @openzeppelin ของ harness)
npm ci --prefix test/contracts
node scripts/build-artifact.mjs
```

- reuse `compilePetChain()` จาก `test/contracts/harness/compile.mjs` — solc-js 0.8.28, optimizer 200 runs, evmVersion paris (ตัว compile เดียวกับ contract harness ทั้ง repo)
- เขียน `web/src/features/deploy/artifact.json` (abi + bytecode + `sourceSha256`) — **deterministic**: ไม่มี timestamp, รันซ้ำได้ hash เดิม (ยืนยันด้วย sha256 ตอนพัฒนา)
- artifact ถูก **commit มากับ repo** และมีเทสต์เทียบ `sourceSha256` กับ `contracts/PetChain.sol` ปัจจุบัน — ถ้าแก้ contract แล้วลืมรัน script นี้ `npm test` จะ fail ทันที
- หน้า /deploy import artifact เป็น lazy chunk แยก (`DeployPage-*.js`) — ไม่หนักหน้าแรก

## ต่างจาก CLI script ของ DevOps (`scripts/deploy-sepolia.mjs`)

| | หน้าเว็บ `/deploy` | CLI `deploy-sepolia.mjs` |
|---|---|---|
| การลงนาม | MetaMask popup (ผู้ใช้กดยืนยันเอง) | `DEPLOYER_PRIVATE_KEY` จาก env |
| private key | ไม่มีในระบบเลย | อ่านจาก env เท่านั้น script ไม่ print/log |
| เงื่อนไข | browser + extension + ETH ผ่านเกณฑ์ (estimate จาก RPC หรือ floor 0.05 ETH) | node + RPC, มี `--dry-run` ที่ไม่ต้องมี key |
| ที่อยู่ผลลัพธ์ | แสดงบนหน้า + ปุ่มคัดลอก + Etherscan | เขียน `deployments/sepolia.json` (manifest กลาง) |
| เหมาะกับ | deploy ครั้งแรก/demo แบบไม่จัดการ key | automation/CI และ deployment ที่ต้องการ manifest ไฟล์ |

ทั้งสองทาง compile จาก source เดียวกันด้วย settings เดียวกัน (reuse harness) — bytecode ที่ได้ตรงกัน ทางใดทางหนึ่ง deploy แล้วอีกทางไม่จำเป็น

## การเชื่อม MetaMask บนหน้าแรก (`/`)

- การ์ด "เชื่อม Wallet เพื่อใช้ระบบ" บนหน้าแรก: connect → switch Sepolia → **พยายาม SIWE handshake** (`/auth/nonce` → sign → `/auth/verify`) ต่อเมื่อ API พร้อม
- ถ้า API ยังล่ม/ยังไม่ตั้ง `VITE_API_URL`: แสดง **"เชื่อม wallet แล้ว (ยังไม่ได้ยืนยันกับเซิร์ฟเวอร์)"** พร้อมเหตุผล — ห้ามปลอมสถานะ login (pattern เดียวกับ `docs/owner-public-integration.md`: `/auth/*` ของ kanakarn ยัง 501 อยู่)
- เปลี่ยน account/เครือข่ายกลางทาง → การ์ด reset กลับต้น (ผ่าน `watchWallet` ของ adapter แบบเดียวกับ OwnerApp)

## ผลทดสอบจริง (2026-11-30, หลังแก้ cryptoz-review)

- `npm test` (web) — node --test **56 tests, 56 pass, 0 fail** (เดิม 31 + deploy-core 25 ใหม่: artifact validation, committee format/ซ้ำ/ครบ, encodeDeploy + decode tail 96 bytes ตรง, CREATE address จาก from+nonce, state machine รวม state `validate-committee`, checkBalance กับเกณฑ์ requiredWei, estimateRequiredWei ตัวเลข gas จริง 22,823,974 units, artifact ตรง source hash)
- `npm run build` — vite build ผ่าน, `DeployPage-*.js` 68.53 kB (lazy, มี artifact), smoke-dist **PASS ทั้งหมด 8 รายการ** (เพิ่ม 2: bytecode ของ artifact.json อยู่ใน bundle, โค้ดหน้า /deploy อยู่ใน bundle)
- Playwright E2E — **ข้าม**: ไม่มี browser binaries ในเครื่อง build (เหตุผลเดียวกับ `docs/owner-public-integration.md` §ผลทดสอบ)
- ธุรกรรมจริงบน Sepolia — **ยังไม่ได้รัน** (ต้องใช้ wallet จริง + ETH จริง อยู่นอกขอบเขต CI) — flow ที่เหนือขั้น "กดยืนยันใน popup" ผ่านการทดสอบด้วย logic test เท่านั้น

## ข้อจำกัด

- contract address จาก fallback `from + nonce` ถูกต้องเฉพาะธุรกรรม CREATE ธรรมดา (หน้านี้ส่งแบบนั้นเสมอ) — ถ้า wallet ทำ tx แบบ contract-deploy พิเศษ (EIP-7702 ฯลฯ) อาจคลาดเคลื่อน; ระบบใช้ `receipt.contractAddress` เป็นตัวก่อนเสมอ
- หน้านี้ไม่มี access control — เข้า `/deploy` ได้ทุกคน แต่ deploy ใช้เงิน wallet ผู้กดเองและผลลัพธ์เป็น contract ใหม่แยกต่างหาก ไม่กระทบ deployment กลาง; ป้าย "สำหรับผู้ดูแลระบบ" เป็นเครื่องเตือน ไม่ใช่ barrier
- หลัง deploy ต้องตั้ง manifest (`VITE_CONTRACT_ADDRESS` / `VITE_DEPLOYMENT_BLOCK`) ด้วยมือ — หน้าเว็บยังไม่เขียน `deployments/sepolia.json` เอง (CLI ทาง DevOps เขียนให้)
- SIWE บนหน้าแรกยังผ่านการเทสต์ด้วย mock เท่านั้น (`web/test/auth-handshake.test.js`) — เทสต์ซ้ำกับ backend จริงเมื่อ `/auth/*` พร้อม
