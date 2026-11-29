# PetChain Contract Test Harness (T01–T24)

Automated tests สำหรับ `contracts/PetChain.sol` — รันในเครื่องได้จริง **ไม่ต้องใช้ Remix**
แปลงจาก matrix `remix-testplan.md` (T01–T24) + edge case ที่ค้นพบเอง (EDGE-E1)

## Stack

| ส่วน | ตัวเลือก | เหตุผล |
|---|---|---|
| compile | `solc` (solc-js, WASM) | npm ล้วน ไม่ต้องโหลด solc binary — ทำงานบน Windows ได้ทันที |
| EVM | `@ethereumjs/vm` (pure JS) | local EVM จำลอง dev chain ไม่ต้องมี anvil/ganache |
| ABI encode/decode | `viem` | decode revert (custom error + require string) และ event logs ได้ในตัว |
| runner | `node --test` | ตรงกับ convention เดิมของทีม (test/e2e) |

Calls ถูกส่งตรงเข้า EVM (`evm.runCall`) ในนาม address จำลอง — ไม่มี signing/gas จริง
เวลาบน chain ควบคุมได้ผ่าน `chain.advanceTime()` (ใช้ทดสอบ expiry/TTL)
Private key ทั้งหมดเป็น dev key สาธารณะ (anvil well-known keys) — **ห้ามใช้บน chain จริง**

## วิธีรัน (คำสั่งเดียวจบ)

```bash
cd test/contracts
npm install   # ครั้งแรกครั้งเดียว
npm test      # = node --test *.test.mjs
```

รันเฉพาะกลุ่ม:

```bash
node --test core.test.mjs        # T01-T04, T13, T24
node --test transfer.test.mjs    # T05-T10
node --test dispute.test.mjs     # T11, T12, T14-T19, EDGE-E1
node --test governance.test.mjs  # T20-T22
node --test suspension.test.mjs  # T23
```

## ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `harness/compile.mjs` | compile `contracts/PetChain.sol` ด้วย solc-js (evmVersion paris, optimizer 200 runs) |
| `harness/chain.mjs` | local EVM + encode/decode + dev accounts + `advanceTime()` |
| `harness/setup.mjs` | deploy + grant roles + seed ทะเบียนเต็มสิทธิ์ + helpers (`expectRevert`, `assertEvent`) |
| `core.test.mjs` | T01 ลงทะเบียน, T02 กันชิปซ้ำ, T03/T04 ออกบัตร, T13 สิทธิ์, T24 constructor |
| `transfer.test.mjs` | T05–T10 โอนสองฝ่าย + lost & found |
| `dispute.test.mjs` | T11, T12, T14–T19 ข้อพิพาท/resolution 2-in-3 + EDGE-E1 |
| `governance.test.mjs` | T20–T22 governance 2-in-3 |
| `suspension.test.mjs` | T23 ระงับ/ปลดระงับทะเบียน |
| `harness/smoke.mjs` | สคริปต์ sanity check ของ harness (ไม่ใช่ test) |

## ผลล่าสุด

`30 tests, 30 pass, 0 fail` (T01–T24 + เคสย่อย T11b/T12b/T21b/T23b + EDGE-E1/EDGE-E1b)

- **EDGE-E1** — dispute ซ้อน 2 เรื่อง resolve เรื่องแรกต้องไม่ปลด ownership: เคย fail พบ bug
  ใน `_executeResolution` และแก้แล้วใน commit `a9599cf` (เพิ่ม guard `_hasActiveDispute`)
- **EDGE-E1b** — พฤติกรรม ChangeHolder ขณะอีกเรื่อง frozen: holder เปลี่ยนตามคำตัดสิน,
  ownership คง Disputed, โอนยัง revert จนกว่าเรื่องสองจะ resolve
  (จบด้วย stuck-Disputed เมื่อ prevOwnership ถูกจดขณะอีกเรื่องค้าง — เป็น **ข้อจำกัดที่ทีม
  บันทึก decision ไว้** ไม่ใช่ bug; ดู comment ในเคส)
- **T08** — เอกสาร testplan ถูกแก้ให้ตรงพฤติกรรมจริง (revert + สถานะคง Pending, ไม่มีการเขียน Expired)
