// chain.mjs — local EVM (pure JS, @ethereumjs/vm) + ABI encode/decode (viem)
// สายส่ง: ไม่มี signing/nonce/gas จริง — ส่ง call ตรงเข้า EVM ในนาม address ใดก็ได้ (เหมาะกับ dev-chain จำลอง)
// ⚠️ private key ด้านล่างเป็น dev key สาธารณะที่รู้จักกันทั่วไป (anvil/hardhat well-known) ห้ามใช้บน chain จริง
import { VM } from '@ethereumjs/vm';
import { Address, hexToBytes, bytesToHex } from '@ethereumjs/util';
import { Block } from '@ethereumjs/block';
import { privateToAddress } from '@ethereumjs/util';
import {
  encodeFunctionData,
  decodeFunctionResult,
  decodeErrorResult,
  decodeEventLog,
  getEventSelector,
  decodeAbiParameters,
} from 'viem';

export const BASE_TIMESTAMP = 1_700_000_000n; // เวลาเริ่มต้น chain จำลอง (ค.ศ. 2023)
const CALL_GAS = 30_000_000n;

// dev accounts 10 บัญชี (anvil well-known keys — จำลองเท่านั้น)
const DEV_KEYS = [
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  '0x7c852118294e51e653712a81e05800f419141751be58f605c6b847d84585cd4d',
  '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
  '0x8b3a350cf5c34c9194ca85829a2df0ec8503aef1abc279815f9f51cec7f78bcc',
  '0x92db14e403b83dfe3df233f83dfa3a0d7096f4763b950a957fa0d0c25e56a5b',
  '0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356',
  '0xdbda1821b80551c9d6593932927fb6f602ade5e95b6d739c4276c62d2acf566',
  '0x2a871d0798f97d79848a013d4936a183bfef2f76e21e50688a48e07ea3a2d0f',
];

export function devAccounts(labels = ['deployer', 'C1', 'C2', 'C3', 'VET', 'REVIEWER', 'ownerA', 'ownerB', 'stranger', 'newMember']) {
  return labels.map((label, i) => ({ label, privateKey: DEV_KEYS[i], address: bytesToHex(privateToAddress(hexToBytes(DEV_KEYS[i]))).toLowerCase() }));
}

function decodeRevert(returnData, abi) {
  const data = bytesToHex(returnData || new Uint8Array(0));
  if (data === '0x' || data.length < 10) {
    return { kind: 'raw', message: data };
  }
  const selector = data.slice(0, 10);
  if (selector === '0x08c379a0') {
    // require(string) / revert('...')
    const [message] = decodeAbiParameters([{ type: 'string' }], `0x${data.slice(10)}`);
    return { kind: 'require', message };
  }
  if (selector === '0x4e487b71') {
    const [code] = decodeAbiParameters([{ type: 'uint256' }], `0x${data.slice(10)}`);
    return { kind: 'panic', message: `Panic(0x${Number(code).toString(16)})` };
  }
  const errorsAbi = abi.filter((item) => item.type === 'error');
  // error จาก OpenZeppelin ที่ inherit มา (ถ้า solc ไม่ใส่ใน abi ให้เติมมือ)
  errorsAbi.push({
    type: 'error',
    name: 'AccessControlUnauthorizedAccount',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'neededRole', type: 'bytes32' },
    ],
  });
  try {
    const { errorName, args } = decodeErrorResult({ abi: errorsAbi, data });
    return { kind: 'custom', name: errorName, args: Object.values(args ?? {}) };
  } catch {
    return { kind: 'raw', message: data };
  }
}

export function revertMessage(r) {
  if (!r) return 'no revert';
  if (r.kind === 'require') return r.message;
  if (r.kind === 'custom') return `${r.name}${r.args && r.args.length ? `(${r.args.map(String).join(',')})` : ''}`;
  return r.message ?? String(r.kind);
}

export class Chain {
  constructor() {
    this.ts = BASE_TIMESTAMP;
    this._vm = null;
    this._block = null;
  }

  async init() {
    this._vm = await VM.create({ hardfork: 'cancun' });
    this._block = this._mkBlock();
    return this;
  }

  _mkBlock() {
    return Block.fromBlockData({ header: { number: 1n, timestamp: this.ts } }, { skipConsensusFormatValidation: true });
  }

  /** ขยับ block.timestamp (สำหรับทดสอบ expiry/TTL) */
  advanceTime(seconds) {
    this.ts += BigInt(seconds);
    this._block = this._mkBlock();
  }

  _addr(a) {
    return new Address(hexToBytes(a));
  }

  /** deploy bytecode (พร้อม constructor args ถ้ามี) → คืน address '0x...' (runCall แบบไม่มี `to` = CREATE) */
  async deploy(caller, bytecodeWithArgs) {
    const res = await this._vm.evm.runCall({
      caller: this._addr(caller),
      data: hexToBytes(bytecodeWithArgs),
      gasLimit: 10_000_000n,
      block: this._block,
    });
    if (res.execResult.exceptionError) {
      throw new Error(`deploy reverted: ${revertMessage(decodeRevert(res.execResult.returnValue, []))}`);
    }
    return bytesToHex(res.createdAddress.bytes);
  }

  /** เรียก function ตรงเข้า EVM → { ok, value, logs, revert } */
  async call(from, to, data, abi) {
    const res = await this._vm.evm.runCall({
      caller: this._addr(from),
      to: this._addr(to), // evm@2 ใช้ชื่อ option `to` (ไม่ใช่ address)
      data: hexToBytes(data),
      gasLimit: CALL_GAS,
      block: this._block,
    });
    const exec = res.execResult;
    if (exec.exceptionError) {
      return { ok: false, revert: decodeRevert(exec.returnValue, abi), logs: exec.logs ?? [] };
    }
    return { ok: true, raw: bytesToHex(exec.returnValue || new Uint8Array(0)), logs: exec.logs ?? [] };
  }
}

/** ตัวครอง contract 1 instance — encode/decode ตาม ABI, ตรวจ event จาก logs ของ call ล่าสุด */
export class Contract {
  constructor(chain, abi, address) {
    this.chain = chain;
    this.abi = abi;
    this.address = address;
  }

  async read(from, functionName, args = []) {
    // view function: ใช้ call เดียวกัน (state ไม่เปลี่ยน) — ไม่เพิ่ม timestamp
    return this.write(from, functionName, args);
  }

  async write(from, functionName, args = []) {
    const data = encodeFunctionData({ abi: this.abi, functionName, args });
    const result = await this.chain.call(from, this.address, data, this.abi);
    if (result.ok) {
      const item = this.abi.find((i) => i.type === 'function' && i.name === functionName);
      const outputs = item?.outputs ?? [];
      result.value =
        outputs.length === 0
          ? undefined
          : decodeFunctionResult({ abi: this.abi, functionName, data: result.raw || '0x' });
    }
    result.events = decodeLogs(result.logs, this.abi);
    result.value = deepLowerAddress(result.value);
    for (const e of result.events) e.args = deepLowerAddress(e.args);
    return result;
  }

  /** topic0 ของ event ใน ABI (สำหรับ grep ใน logs) */
  eventSelector(eventName) {
    const item = this.abi.find((i) => i.type === 'event' && i.name === eventName);
    if (!item) throw new Error(`event not in ABI: ${eventName}`);
    return getEventSelector(item);
  }
}

// viem decode address แบบ checksummed — ทำให้เป็น lowercase ทั้ง tree เพื่อเทียบกับ byLabel ได้ตรง
function deepLowerAddress(v) {
  if (typeof v === 'string') {
    return /^0x[0-9a-fA-F]{40}$/.test(v) ? v.toLowerCase() : v;
  }
  if (Array.isArray(v)) return v.map(deepLowerAddress);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = deepLowerAddress(x);
    return out;
  }
  return v;
}

function decodeLogs(logs, abi) {
  return (logs ?? [])
    .map((l) => {
      const topics = l[1].map((t) => bytesToHex(t));
      const data = bytesToHex(l[2] || new Uint8Array(0));
      try {
        return decodeEventLog({ abi, topics, data });
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
