/**
 * Event indexer (Project.md §8, §17)
 * - idempotent: unique (chainId, txHash, logIndex) — ซิงซ้ำไม่เกิด event ซ้ำ
 * - reorg: เก็บ blockHash ทุก event, เมื่อ hash ที่ block height นั้นเปลี่ยน
 *   → ลบ event ของ block เดิมทั้ง block แล้ว sync ใหม่
 * - state: IndexerState.lastSyncedBlock ต่อ chain
 */
const { ethers } = require('ethers');
const { PETCHAIN_EVENTS_ABI } = require('../abi/events');

const INDEXABLE_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function makeIface() {
  return new ethers.Interface(PETCHAIN_EVENTS_ABI);
}

/** serialize args: BigInt → string, bytes32 คงรูป 0x… */
function serializeLog(decoded) {
  const args = {};
  for (const param of decoded.fragment.inputs) {
    const value = decoded.args[param.name];
    args[param.name] = typeof value === 'bigint' ? value.toString() : value;
  }
  return args;
}

class EventIndexer {
  /**
   * @param {object} opts
   * @param {object} opts.db Prisma client
   * @param {object} opts.provider ethers JsonRpcProvider (inject ได้เพื่อ test)
   * @param {number} opts.chainId
   * @param {string} opts.contractAddress
   * @param {number|null} opts.deploymentBlock
   * @param {number} [opts.confirmations] รอ N block ก่อน sync เพื่อลดโอกาส reorg ทับ
   * @param {number} [opts.reorgWindow] ช่วง block ท้ายสุดที่เช็ก blockHash ซ้ำทุกรอบ
   */
  constructor({ db, provider, chainId, contractAddress, deploymentBlock = null, confirmations = 2, reorgWindow = 20 }) {
    if (!INDEXABLE_ADDRESS.test(contractAddress || '')) {
      throw new Error('EventIndexer requires a valid CONTRACT_ADDRESS');
    }
    this.db = db;
    this.provider = provider;
    this.chainId = chainId;
    this.contractAddress = contractAddress;
    this.deploymentBlock = deploymentBlock;
    this.confirmations = confirmations;
    this.reorgWindow = reorgWindow;
    this.iface = makeIface();
  }

  /** decode log เป็น event row หรือ null หากไม่ใช่ event ของ contract เรา */
  decodeLog(log) {
    let decoded;
    try {
      decoded = this.iface.parseLog({ topics: [...log.topics], data: log.data });
    } catch {
      return null;
    }
    if (!decoded) return null;
    return {
      txHash: log.transactionHash.toLowerCase(),
      logIndex: Number(log.index ?? log.logIndex),
      blockNumber: Number(log.blockNumber),
      blockHash: String(log.blockHash).toLowerCase(),
      eventType: decoded.name,
      payload: JSON.stringify({
        args: serializeLog(decoded),
        address: log.address ? String(log.address).toLowerCase() : this.contractAddress.toLowerCase(),
      }),
    };
  }

  /**
   * บันทึก event ชุดเดียวแบบ idempotent + ตรวจ reorg ระดับ log
   * คืน { inserted, kept, replaced }
   * ชน unique (เช่น sync พร้อมกัน 2 request) → นับเป็น kept ไม่ throw
   */
  async storeLogs(decodedLogs) {
    let inserted = 0;
    let kept = 0;
    let replaced = 0;
    for (const ev of decodedLogs) {
      if (!ev) continue;
      const existing = await this.db.chainEvent.findUnique({
        where: { chainId_txHash_logIndex: { chainId: this.chainId, txHash: ev.txHash, logIndex: ev.logIndex } },
      });
      if (!existing) {
        try {
          await this.db.chainEvent.create({ data: { chainId: this.chainId, ...ev } });
          inserted += 1;
        } catch (err) {
          // race: อีก request insert ก่อนหน้า — นับเป็น kept (idempotent) ไม่ใช่ 500
          if (err && err.code === 'P2002') {
            kept += 1;
          } else {
            throw err;
          }
        }
      } else if (existing.blockHash !== ev.blockHash || existing.blockNumber !== BigInt(ev.blockNumber)) {
        // reorg — tx เดิมถูกแทนที่/ย้าย block
        await this.db.chainEvent.update({
          where: { id: existing.id },
          data: { blockHash: ev.blockHash, blockNumber: BigInt(ev.blockNumber), eventType: ev.eventType, payload: ev.payload, seenAt: new Date() },
        });
        replaced += 1;
      } else {
        kept += 1;
      }
    }
    return { inserted, kept, replaced };
  }

  /**
   * Reorg guard: เทียบ blockHash ที่เคยบันทึกกับ blockHash ปัจจุบันของ block height เดียวกัน
   * ถ้าไม่ตรง → ลบเฉพาะ row ที่ blockHash เก่า (ไม่แตะ row ที่ blockHash ตรงปัจจุบันแล้ว)
   * คืนจำนวน row ที่ถูก wipe
   */
  async wipeStaleBlocks(fromBlock, toBlock) {
    const events = await this.db.chainEvent.findMany({
      where: { chainId: this.chainId, blockNumber: { gte: BigInt(fromBlock), lte: BigInt(toBlock) } },
      select: { blockNumber: true, blockHash: true },
      distinct: ['blockNumber'],
    });
    let wiped = 0;
    for (const { blockNumber, blockHash } of events) {
      const block = await this.provider.getBlock(Number(blockNumber));
      const currentHash = block ? String(block.hash).toLowerCase() : null;
      if (!currentHash || currentHash !== String(blockHash).toLowerCase()) {
        const result = await this.db.chainEvent.deleteMany({
          where: { chainId: this.chainId, blockNumber, blockHash: { not: currentHash ?? '' } },
        });
        wiped += result.count;
      }
    }
    return wiped;
  }

  /** sync ช่วง block [fromBlock, toBlock] — คืนสรุปผล */
  async syncRange(fromBlock, toBlock) {
    if (toBlock < fromBlock) return { fromBlock, toBlock, inserted: 0, kept: 0, replaced: 0, wiped: 0 };
    const wiped = await this.wipeStaleBlocks(fromBlock, toBlock);
    const logs = await this.provider.getLogs({
      address: this.contractAddress,
      fromBlock,
      toBlock,
    });
    const decoded = logs.map((log) => this.decodeLog(log)).filter(Boolean);
    const stats = await this.storeLogs(decoded);
    await this.saveState(toBlock);
    return { fromBlock, toBlock, ...stats, wiped };
  }

  /** sync ตาม receipt ของ tx หนึ่ง (ใช้กับ GET /transactions/:hash ด้วย) */
  async syncTx(txHash) {
    const receipt = await this.provider.getTransactionReceipt(txHash);
    if (!receipt) return null;
    // reorg guard ก่อน insert เสมอ — wipe ลบเฉพาะ row ที่ blockHash ไม่ตรงปัจจุบัน
    if (receipt.blockNumber) {
      await this.wipeStaleBlocks(Number(receipt.blockNumber), Number(receipt.blockNumber));
    }
    const decoded = (receipt.logs || [])
      .filter((log) => log.address && log.address.toLowerCase() === this.contractAddress.toLowerCase())
      .map((log) => this.decodeLog(log))
      .filter(Boolean);
    const stats = await this.storeLogs(decoded);
    if (receipt.blockNumber) {
      const state = await this.getState();
      const blockNumber = BigInt(receipt.blockNumber);
      if (!state || blockNumber > state.lastSyncedBlock) {
        await this.saveState(receipt.blockNumber);
      }
    }
    return { receipt, ...stats };
  }

  async getState() {
    const state = await this.db.indexerState.findUnique({ where: { chainId: this.chainId } });
    return state ? { ...state, lastSyncedBlock: Number(state.lastSyncedBlock) } : null;
  }

  async saveState(blockNumber) {
    const value = BigInt(blockNumber);
    const existing = await this.db.indexerState.findUnique({ where: { chainId: this.chainId } });
    if (!existing) {
      await this.db.indexerState.create({ data: { chainId: this.chainId, lastSyncedBlock: value } });
    } else if (value > existing.lastSyncedBlock) {
      await this.db.indexerState.update({ where: { chainId: this.chainId }, data: { lastSyncedBlock: value } });
    }
  }

  /**
   * sync รอบปกติ: จาก lastSyncedBlock+1 (หรือ deploymentBlock) ถึง latest-confirmations
   * พร้อม reorg guard ย้อนหลัง reorgWindow block
   */
  async sync() {
    const head = await this.provider.getBlockNumber();
    const safeHead = head - this.confirmations;
    if (safeHead < 0) return { skipped: 'not enough confirmations', head };
    const state = await this.getState();
    const start = state ? state.lastSyncedBlock - this.reorgWindow + 1 : (this.deploymentBlock ?? Math.max(0, safeHead - this.reorgWindow));
    const fromBlock = Math.max(0, Math.min(start, safeHead));
    return this.syncRange(fromBlock, safeHead);
  }
}

module.exports = { EventIndexer, makeIface };
