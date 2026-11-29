// deploy-sepolia.mjs — deploy contracts/PetChain.sol ขึ้น Sepolia ด้วย viem + solc-js
//
// การใช้งาน:
//   node scripts/deploy-sepolia.mjs --dry-run          # compile + เตรียม tx + gas estimate (ไม่ส่งจริง, ไม่ต้องมี key)
//   node scripts/deploy-sepolia.mjs                    # deploy จริง — ต้องมี env: DEPLOYER_PRIVATE_KEY, COMMITTEE_ADDRESSES
//
// Env vars (ตั้งผ่าน .env เท่านั้น — ห้าม paste key ใน terminal history/แชท):
//   DEPLOYER_PRIVATE_KEY  private key ของ deployer (จำเป็นเฉพาะโหมด deploy จริง)
//   COMMITTEE_ADDRESSES   address คณะกรรมการ 3 คน คั่นด้วย comma (จำเป็นเฉพาะโหมด deploy จริง)
//   SEPOLIA_RPC_URL       JSON-RPC endpoint (default: public RPC ของ Sepolia)
//   DRY_RUN_RPC_URL       (optional) RPC สำหรับ dry-run ถ้าอยากใช้ต่างจากข้างบน
//
// ความปลอดภัย:
//   - private key อ่านจาก env เท่านั้น — script ไม่มีการ print/log key หรือ seed phrase ทุกกรณี
//   - ไม่มีการเขียน key ลงไฟล์ใด ๆ; deployments/sepolia.json เก็บเฉพาะ address/hash สาธารณะ
//
// Reuse: compilePetChain() จาก test harness (solc 0.8.28, optimizer 200, evmVersion paris)
//        viem/solc โหลดจาก test/contracts/node_modules — ไม่ต้อง npm install เพิ่ม

import { createRequire } from 'node:module';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..');
const NODE_MODULES = join(REPO_ROOT, 'test', 'contracts', 'node_modules');
const MANIFEST_PATH = join(REPO_ROOT, 'deployments', 'sepolia.json');
const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';
const SEPOLIA_CHAIN_ID = 11155111;

// ---------- deps (CJS build ของ viem + solc จาก test/contracts/node_modules) ----------
const requireFromTestDeps = createRequire(join(NODE_MODULES, '..', 'package.json'));
let viem, accounts, chains, actions, solc;
try {
  viem = requireFromTestDeps('viem');
  accounts = requireFromTestDeps('viem/accounts');
  chains = requireFromTestDeps('viem/chains');
  actions = requireFromTestDeps('viem/actions');
  solc = requireFromTestDeps('solc');
} catch (err) {
  console.error('[ERROR] โหลด dependencies ไม่ได้ — ให้รัน `npm install` ใน test/contracts/ ก่อน');
  console.error(`       (ต้องมี viem, solc ใน test/contracts/node_modules) — ${err.message}`);
  process.exitCode = 1;
  throw err;
}

const {
  createPublicClient,
  createWalletClient,
  http,
  formatEther,
  formatGwei,
} = viem;
const { privateKeyToAccount } = accounts;
const { sepolia } = chains;
const { readContract } = actions;
const { encodeDeployData } = viem;

// ---------- args ----------
const DRY_RUN = process.argv.includes('--dry-run');
if (process.argv.some((a) => a === '-h' || a === '--help')) {
  console.log('usage: node scripts/deploy-sepolia.mjs [--dry-run]');
  process.exit(0); // eslint-disable-line -- ก่อนสร้าง handle ใด ๆ จึงไม่มีปัญหา libuv
}

class AbortError extends Error {}
// ใช้ exitCode + throw แทน process.exit() เพื่อไม่ชน libuv assertion บน Windows
function die(msg) {
  process.exitCode = 1;
  throw new AbortError(msg);
}

// ---------- compile (reuse harness) ----------
async function compilePetChain() {
  const harness = await import(
    pathToFileURL(join(REPO_ROOT, 'test', 'contracts', 'harness', 'compile.mjs')).href
  );
  return harness.compilePetChain();
}

// ---------- helpers ----------
const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;
// normalize → checksummed address (รับทั้ง checksum/lowercase/uppercase เหมือน ethers.getAddress ที่ UI ใช้)
// คืน null ถ้า format ไม่ใช่ address
function normalizeAddress(a) {
  try {
    return viem.getAddress(a);
  } catch {
    return null;
  }
}

// คีย์ทดสอบ throwaway สำหรับ dry-run เท่านั้น — ไม่มีมูลค่า ไม่มีบัญชีจริง
// ประกาศแบบชัดเจนว่า "จำลอง" และห้ามนำไปใช้ deploy จริงเด็ดขาด (โหมดจริงต้องใช้ env เท่านั้น)
const DRY_RUN_TEST_KEY =
  '0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd0001';
function dryRunCommittee() {
  const mk = (n) =>
    privateKeyToAccount(
      `0x${'d'.repeat(62)}${String(n).padStart(2, '0')}`,
    ).address;
  return [mk(1), mk(2), mk(3)];
}

async function main() {
  const banner = DRY_RUN
    ? '=== PetChain Sepolia DEPLOY — DRY RUN (ไม่ส่ง transaction จริง) ==='
    : '=== PetChain Sepolia DEPLOY (จริง) ===';
  console.log(banner);

  const rpcUrl = DRY_RUN
    ? (process.env.DRY_RUN_RPC_URL || process.env.SEPOLIA_RPC_URL || DEFAULT_RPC)
    : (process.env.SEPOLIA_RPC_URL || DEFAULT_RPC);

  // ---------- deployer account ----------
  let account = null;
  let simulated = false;
  if (DRY_RUN) {
    const realKey = process.env.DEPLOYER_PRIVATE_KEY;
    if (realKey && realKey.trim()) {
      try {
        account = privateKeyToAccount(realKey.trim());
        console.log(`deployer (key จริงจาก env): ${account.address}`);
      } catch {
        die('DEPLOYER_PRIVATE_KEY ที่ตั้งไว้ format ไม่ถูกต้อง');
      }
    } else {
      simulated = true;
      account = privateKeyToAccount(DRY_RUN_TEST_KEY);
      console.log(
        `[SIMULATED] ไม่พบ DEPLOYER_PRIVATE_KEY — ใช้ test key จำลอง (throwaway ไม่มีมูลค่า): ${account.address}`,
      );
    }
  } else {
    const key = process.env.DEPLOYER_PRIVATE_KEY;
    if (!key || !key.trim()) {
      console.error(
        [
          '',
          '[ABORT] ยังไม่ได้ตั้ง DEPLOYER_PRIVATE_KEY — deploy จริงต้องมี private key ของ deployer',
          '',
          'วิธีตั้ง (ทำใน .env ที่ root ของ repo — ไฟล์นี้ถูก .gitignore แล้ว ห้าม commit):',
          '  1. เพิ่มบรรทัดใน .env:  DEPLOYER_PRIVATE_KEY=0x...   (key ของ wallet ที่มี Sepolia ETH)',
          '  2. เพิ่มบรรทัด:          COMMITTEE_ADDRESSES=0xAAA...,0xBBB...,0xCCC...  (กรรมการ 3 คน)',
          '  3. โหลด env แล้วรัน:     node scripts/deploy-sepolia.mjs',
          '',
          '⚠️  ห้าม paste key ลง terminal โดยตรง (จะติด history) และห้ามส่ง key ในแชท/อีเมล',
          '⚠️  ใช้ wallet แยกเฉพาะงาน deploy เท่านั้น — ไม่ใช่ wallet หลักที่เก็บ asset จริง',
          '',
        ].join('\n'),
      );
      process.exitCode = 1;
      throw new AbortError(''); // ข้อความแนะนำถูกพิมพ์ด้านบนแล้ว
    }
    try {
      account = privateKeyToAccount(key.trim());
    } catch {
      die('DEPLOYER_PRIVATE_KEY format ไม่ถูกต้อง (ต้องเป็น hex 64 ตัว ขึ้นต้น 0x)');
    }
    console.log(`deployer: ${account.address}`);
  }

  // ---------- committee args ----------
  let committee;
  if (DRY_RUN && simulated) {
    committee = dryRunCommittee();
    console.log(
      `[SIMULATED] committee (จำลองจาก test key เดียวกัน): ${committee.join(', ')}`,
    );
  } else {
    const raw = (process.env.COMMITTEE_ADDRESSES || '').trim();
    if (!raw) {
      die(
        DRY_RUN
          ? 'มี key จริงแต่ไม่มี COMMITTEE_ADDRESSES — ตั้ง env COMMITTEE_ADDRESSES=0x...,0x...,0x... (กรรมการ 3 คน)'
          : 'ต้องตั้ง COMMITTEE_ADDRESSES=0x...,0x...,0x... (address กรรมการ 3 คน ตาม template manifest)',
      );
    }
    const list = raw.split(',').map((s) => s.trim());
    const normalized = list.map((a) => {
      const c = normalizeAddress(a);
      if (!c) die(`COMMITTEE_ADDRESSES มี address ไม่ถูกต้อง: "${a}"`);
      if (c.toLowerCase() === ZERO_ADDRESS) {
        die(
          `COMMITTEE_ADDRESSES มี zero address (0x0000...0000) — Wallet ไม่ถูกต้อง (UI บล็อก ZeroAddress เช่นเดียวกัน — กรรมการต้องเป็น address wallet จริง)`,
        );
      }
      return c;
    });
    if (normalized.length !== 3) {
      die(`COMMITTEE_ADDRESSES ต้องมี 3 address (ได้มา ${normalized.length})`);
    }
    if (new Set(normalized.map((a) => a.toLowerCase())).size !== 3) {
      die('COMMITTEE_ADDRESSES มี address ซ้ำกัน');
    }
    committee = normalized;
    console.log(`committee: ${committee.join(', ')}`);
  }

  // ---------- compile ----------
  console.log('\n[1/6] compile contracts/PetChain.sol (solc-js)...');
  const { abi, bytecode } = await compilePetChain();
  const bytecodeLen = (bytecode.length - 2) / 2;
  console.log(
    `  OK — solc ${solc.version ? solc.version() : requireFromTestDeps('solc/package.json').version}` +
      `, bytecode ${bytecodeLen} bytes`,
  );

  const deployData = encodeDeployData({ abi, args: [committee], bytecode });

  // ---------- RPC client ----------
  console.log(`\n[2/6] เชื่อมต่อ RPC: ${rpcUrl}`);
  const chain = { ...sepolia };
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });

  let chainId;
  try {
    chainId = await publicClient.getChainId();
    console.log(`  chainId: ${chainId}`);
  } catch (err) {
    if (DRY_RUN) {
      console.log(
        `  [WARN] RPC เข้าไม่ได้ (${err.message.split('\n')[0]}) — รายงานค่าบน-chain ไม่ได้ ข้ามไป estimate แบบ local`,
      );
      chainId = SEPOLIA_CHAIN_ID;
    } else {
      die(`เชื่อมต่อ RPC ไม่สำเร็จ: ${err.message}`);
    }
  }
  if (chainId !== SEPOLIA_CHAIN_ID) {
    die(`RPC นี้ไม่ใช่ Sepolia (chainId ${chainId} ≠ ${SEPOLIA_CHAIN_ID}) — ห้าม deploy`);
  }

  // ---------- balance ----------
  let balance = null;
  if (!simulated) {
    try {
      balance = await publicClient.getBalance({ address: account.address });
      console.log(
        `  balance ก่อน deploy: ${formatEther(balance)} ETH (Sepolia)`,
      );
    } catch (err) {
      if (!DRY_RUN) die(`อ่าน balance ไม่สำเร็จ: ${err.message}`);
      console.log(`  [WARN] อ่าน balance ไม่ได้ (RPC ล่ม?) — ข้าม`);
    }
  } else {
    console.log('  [SIMULATED] balance: (ไม่เชื่อม wallet จริง — ข้าม)');
  }

  // ---------- gas estimate ----------
  console.log('\n[3/6] estimate gas ของ transaction deploy...');
  let gas = null;
  let gasPrice = null;
  let onChainEstimate = false;
  try {
    gas = await publicClient.estimateGas({
      account: account.address,
      data: deployData,
    });
    const fees = await publicClient.estimateFeesPerGas();
    gasPrice = fees.maxFeePerGas ?? fees.gasPrice;
    onChainEstimate = true;
    console.log(`  gas (eth_estimateGas): ${gas}`);
    console.log(
      `  maxFeePerGas: ${formatGwei(gasPrice)} gwei → ค่า gas โดยประมาณ: ${formatEther(gas * gasPrice)} ETH`,
    );
  } catch (err) {
    // intrinsic gas แบบ local: 21000 (base) + calldata cost (non-zero byte = 16)
    let calldataCost = 21000;
    for (let i = 2; i < deployData.length; i += 2) {
      if (deployData.slice(i, i + 2) !== '00') calldataCost += 16;
      else calldataCost += 4;
    }
    calldataCost += 32000; // contract creation cost
    gas = calldataCost;
    console.log(
      `  [${DRY_RUN ? 'WARN' : 'ERROR'}] estimate บน node ไม่สำเร็จ (${err.message.split('\n')[0]})`,
    );
    console.log(
      `  ค่า gas ขั้นต่ำจาก calldata (local, ไม่ใช่ค่า node จริง): ~${gas} + overhead execution → คาดหมายรวม ~1.2x ≈ ${Math.round(gas * 1.2)}`,
    );
    if (!DRY_RUN) {
      die('โหมด deploy จริงต้อง estimate gas บน node สำเร็จก่อน — ลอง RPC อื่น (SEPOLIA_RPC_URL)');
    }
  }

  // ---------- balance guard (โหมดจริง) ----------
  if (!DRY_RUN) {
    if (balance === null) {
      die('อ่าน balance ไม่ได้ — ไม่ยอม deploy ทั้งที่ไม่รู้ว่ามี gas พอ (ป้องกัน tx ค้าง)');
    }
    if (!onChainEstimate) {
      die('ไม่มี gas estimate จาก node — ไม่ยอม deploy (ดูข้อความข้างบน)');
    }
    const needed = (gas * gasPrice * 11n) / 10n; // +10% buffer
    if (balance < needed) {
      die(
        `balance ${formatEther(balance)} ETH น้อยกว่าค่า gas ประมาณการ ${formatEther(needed)} ETH (gas*price + 10% buffer) — เติม Sepolia ETH ก่อน (faucet ดู deployments/README.md)`,
      );
    }
  }

  if (DRY_RUN) {
    console.log('\n=== DRY-RUN SUMMARY (ไม่มี transaction ถูกส่ง) ===');
    console.log(`  mode: dry-run${simulated ? ' [SIMULATED account/committee]' : ' [key จริง แต่ไม่ส่ง]'}`);
    console.log(`  deployer: ${account.address}`);
    console.log(`  rpc: ${rpcUrl} (chainId ${chainId})`);
    console.log(`  bytecode: ${bytecodeLen} bytes`);
    console.log(
      `  gas estimate${onChainEstimate ? ' (จาก node)' : ' (local intrinsic เท่านั้น — node estimate ไม่สำเร็จ)'}: ${gas}${gasPrice ? ` @ ~${formatGwei(gasPrice)} gwei ≈ ${formatEther(gas * gasPrice)} ETH` : ''}`,
    );
    console.log('  ไม่มีการเขียน deployments/sepolia.json ในโหมด dry-run');
    return;
  }

  // ---------- send deploy tx ----------
  console.log('\n[4/6] ส่ง transaction deploy ขึ้น Sepolia...');
  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(rpcUrl),
  });
  let hash;
  try {
    // +10% headroom เหนือ estimate เพื่อกัน base fee ขยับระหว่างรอ include (convention เดียวกับ balance guard)
    const gasWithHeadroom = (gas * 110n) / 100n;
    console.log(
      `  gas ส่ง: ${gasWithHeadroom} (estimate ${gas} + 10% headroom)`,
    );
    hash = await walletClient.sendTransaction({
      data: deployData,
      gas: gasWithHeadroom,
    });
  } catch (err) {
    die(`ส่ง transaction ไม่สำเร็จ: ${err.message}`);
  }
  console.log(`  tx hash: ${hash}`);
  console.log('  รอ receipt (2 confirmations)...');

  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    confirmations: 2,
    timeout: 300_000,
  });
  if (receipt.status !== 'success') {
    die(`transaction revert บน chain (status: ${receipt.status}) — tx ${hash}`);
  }
  const contractAddress = receipt.contractAddress;
  console.log(`  contract address: ${contractAddress}`);
  console.log(`  block: ${receipt.blockNumber}`);
  console.log(`  gas ใช้จริง: ${receipt.gasUsed}`);

  const balanceAfter = await publicClient.getBalance({ address: account.address });
  console.log(
    `  balance หลัง deploy: ${formatEther(balanceAfter)} ETH (ใช้ไป ${formatEther(balance - balanceAfter)} ETH)`,
  );

  // ---------- ยืนยันว่า contract มีชีวิต ----------
  console.log('\n[5/6] ยืนยัน deploy สำเร็จจริง...');
  const code = await publicClient.getBytecode({ address: contractAddress });
  if (!code || code === '0x') {
    die(`eth_getCode คืนว่าง — contract ไม่ได้อยู่บน chain จริง (tx ${hash})`);
  }
  console.log(`  eth_getCode: ${code.length / 2 - 1} bytes ✓`);

  const ttl = await readContract(publicClient, {
    address: contractAddress,
    abi,
    functionName: 'PROPOSAL_TTL',
  });
  const approvals = await readContract(publicClient, {
    address: contractAddress,
    abi,
    functionName: 'APPROVALS_REQUIRED',
  });
  if (ttl !== 604800n || approvals !== 2n) {
    die(
      `ค่า read กลับมาไม่ตรง constant (PROPOSAL_TTL=${ttl}, APPROVALS_REQUIRED=${approvals}) — หยุด อย่าบันทึก manifest`,
    );
  }
  console.log(
    `  PROPOSAL_TTL() = ${ttl} ✓ , APPROVALS_REQUIRED() = ${approvals} ✓ (contract มีชีวิต)`,
  );

  // ---------- เขียน manifest ----------
  console.log('\n[6/6] เขียน deployments/sepolia.json...');
  const solcVersion = requireFromTestDeps('solc/package.json').version;
  const manifest = {
    $comment: 'สร้างโดย scripts/deploy-sepolia.mjs — ค่าทั้งหมดมาจากธุรกรรมจริง',
    network: 'sepolia',
    chainId,
    contractName: 'PetChain',
    contractAddress,
    deploymentTxHash: hash,
    deploymentBlock: receipt.blockNumber.toString(),
    deployedBy: account.address,
    deployedAt: new Date().toISOString(),
    gasUsed: receipt.gasUsed.toString(),
    compiler: {
      solc: solcVersion,
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
    },
    constructorArgs: { committee },
    links: {
      contract: `https://sepolia.etherscan.io/address/${contractAddress}#code`,
      tx: `https://sepolia.etherscan.io/tx/${hash}`,
    },
  };
  if (!existsSync(dirname(MANIFEST_PATH))) mkdirSync(dirname(MANIFEST_PATH), { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`  เขียนแล้ว: ${MANIFEST_PATH}`);

  console.log('\n=== DEPLOY SUCCESS ===');
  console.log(`  contract: ${contractAddress}`);
  console.log(`  tx: ${hash}`);
  console.log(`  chainId: ${chainId}`);
  console.log(
    '\nขั้นถัดไป: verify Etherscan + อัปเดต CONTRACT_ADDRESS ใน .env ของ web/ และ server/ (ดู .cryptoz/decisions/2026-11-30-predeploy-limitations.md)',
  );
}

main().catch((err) => {
  if (err instanceof AbortError) {
    // ข้อความแนะนำแบบ multiline พิมพ์ไปแล้วในกรณี key ไม่ครบ
    if (err.message) console.error(`\n[ABORT] ${err.message}`);
  } else {
    console.error(`\n[ERROR] ${err?.message ?? err}`);
  }
  process.exitCode = 1;
});
