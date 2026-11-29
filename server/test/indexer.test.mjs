import test from 'node:test';
import { getApp, assert } from './helper.mjs';
import { EventIndexer } from '../src/services/indexer.js';
import { ethers } from 'ethers';

const CONTRACT = '0x' + 'ab'.repeat(20);

/** mock provider จำลอง chain: block hash per height, logs per tx */
function makeMockProvider({ blocks = {}, logs = [], head = 100 }) {
  return {
    async getBlockNumber() {
      return head;
    },
    async getBlock(number) {
      const b = blocks[number];
      return b ? { hash: b.hash, number } : null;
    },
    async getLogs() {
      return logs;
    },
    async getTransactionReceipt(hash) {
      const log = logs.find((l) => l.transactionHash === hash);
      if (!log) return null;
      return {
        hash,
        status: log.receiptStatus ?? 1,
        blockNumber: log.blockNumber,
        blockHash: log.blockHash,
        from: '0x' + '11'.repeat(20),
        to: CONTRACT,
        gasUsed: 21000n,
        confirmations: 5,
        logs: [log],
      };
    },
  };
}

function makeLog({ tx, blockNumber, blockHash, index, petId, topic }) {
  // encode ด้วย ABI จริงของ contract (3 indexed params) เพื่อให้ topic hash ตรง
  const iface = new ethers.Interface(['event PetRegistered(uint256 indexed petId, address indexed holder, bytes32 profileDigest)']);
  const encoded = iface.encodeEventLog(iface.getEvent('PetRegistered'), [BigInt(petId), '0x' + '11'.repeat(20), ethers.ZeroHash]);
  return {
    address: CONTRACT,
    topics: encoded.topics,
    data: encoded.data,
    transactionHash: tx,
    blockNumber,
    blockHash,
    logIndex: index,
    index,
  };
}

async function makeIndexer(provider) {
  const { db } = await getApp();
  return new EventIndexer({
    db, provider, chainId: 11155111, contractAddress: CONTRACT,
    deploymentBlock: 0, confirmations: 2, reorgWindow: 10,
  });
}

test('indexer: sync events idempotent — duplicate sync does not double-insert', async () => {
  const { db } = await getApp();
  const log = makeLog({ tx: '0x' + 'aa'.repeat(32), blockNumber: 90, blockHash: '0x' + 'b0'.repeat(32), index: 0, petId: 7 });
  const provider = makeMockProvider({ blocks: { 90: { hash: '0x' + 'b0'.repeat(32) } }, logs: [log], head: 100 });
  const indexer = await makeIndexer(provider);

  const first = await indexer.syncRange(0, 90);
  assert.equal(first.inserted, 1);
  const second = await indexer.syncRange(0, 90);
  assert.equal(second.inserted, 0);
  assert.equal(second.kept, 1);

  const rows = await db.chainEvent.findMany({});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].eventType, 'PetRegistered');
  assert.equal(rows[0].txHash, log.transactionHash);
  assert.equal(rows[0].logIndex, 0);
  const payload = JSON.parse(rows[0].payload);
  assert.equal(payload.args.petId, '7');
});

test('indexer: reorg — changed block hash wipes stale events and re-sync inserts new', async () => {
  const { db } = await getApp();
  const tx1 = '0x' + 'bb'.repeat(32);
  const oldHash = '0x' + 'c0'.repeat(32);
  const newHash = '0x' + 'c1'.repeat(32);

  const providerV1 = makeMockProvider({
    blocks: { 90: { hash: oldHash } },
    logs: [makeLog({ tx: tx1, blockNumber: 90, blockHash: oldHash, index: 0, petId: 8 })],
    head: 100,
  });
  const indexer1 = await makeIndexer(providerV1);
  await indexer1.syncRange(0, 90);
  assert.equal((await db.chainEvent.findMany({})).length, 1);

  // reorg: block 90 มี hash ใหม่ + tx ใหม่ (tx เดิมหายไป)
  const tx2 = '0x' + 'cc'.repeat(32);
  const providerV2 = makeMockProvider({
    blocks: { 90: { hash: newHash } },
    logs: [makeLog({ tx: tx2, blockNumber: 90, blockHash: newHash, index: 0, petId: 8 })],
    head: 100,
  });
  const indexer2 = await makeIndexer(providerV2);
  const result = await indexer2.syncRange(80, 90);
  assert.equal(result.wiped, 1, 'stale block wiped');
  assert.equal(result.inserted, 1, 'new event inserted');
  const rows = await db.chainEvent.findMany({});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].txHash, tx2);
  assert.equal(rows[0].blockHash, newHash);
});

test('indexer: sync() respects confirmations + state + reorg window', async () => {
  const { db } = await getApp();
  const hash100 = '0x' + 'd0'.repeat(32);
  const logs = [
    makeLog({ tx: '0x' + 'dd'.repeat(32), blockNumber: 100, blockHash: hash100, index: 0, petId: 9 }),
    makeLog({ tx: '0x' + 'ee'.repeat(32), blockNumber: 99, blockHash: '0x' + 'd1'.repeat(32), index: 0, petId: 10 }),
  ];
  const provider = makeMockProvider({
    blocks: { 99: { hash: '0x' + 'd1'.repeat(32) }, 100: { hash: hash100 } },
    logs,
    head: 102,
  });
  const indexer = await makeIndexer(provider);
  const result = await indexer.sync(); // head 102 - confirmations 2 → safe head 100, state null → from 90
  assert.equal(result.inserted, 2);
  assert.equal(result.toBlock, 100);
  const state = await indexer.getState();
  assert.equal(state.lastSyncedBlock, 100);

  // sync ใหม่ — ทุกอย่าง idempotent
  const again = await indexer.sync();
  assert.equal(again.inserted, 0);
  assert.ok(again.kept >= 2);
  const total = await db.chainEvent.findMany({});
  assert.equal(total.length, 2);
});

test('indexer: concurrent storeLogs on the same event does not throw and inserts once', async () => {
  const { db } = await getApp();
  const log = makeLog({ tx: '0x' + 'ff'.repeat(32), blockNumber: 91, blockHash: '0x' + 'e0'.repeat(32), index: 1, petId: 11 });
  const provider = makeMockProvider({ blocks: { 91: { hash: '0x' + 'e0'.repeat(32) } }, logs: [log], head: 100 });
  const indexer = await makeIndexer(provider);
  const decoded = [indexer.decodeLog(log)];
  // sync พร้อมกัน 2 ครั้ง — ต้องไม่ throw (check-then-insert race ชน unique → นับเป็น kept)
  const [r1, r2] = await Promise.all([indexer.storeLogs(decoded), indexer.storeLogs(decoded)]);
  const totalInserted = r1.inserted + r2.inserted;
  const totalKept = r1.kept + r2.kept;
  assert.equal(totalInserted, 1, 'inserted exactly once across concurrent calls');
  assert.equal(totalKept, 1, 'the loser counts as kept');
  const rows = await db.chainEvent.findMany({ where: { txHash: log.transactionHash } });
  assert.equal(rows.length, 1);
});

test('indexer: syncTx wipe does not delete freshly inserted events (selective wipe)', async () => {
  const { db } = await getApp();
  const hash = '0x' + 'e1'.repeat(32);
  const tx = '0x' + 'ab12'.repeat(16);
  const log = makeLog({ tx, blockNumber: 92, blockHash: hash, index: 0, petId: 12 });
  const provider = makeMockProvider({ blocks: { 92: { hash } }, logs: [log], head: 100 });
  const indexer = await makeIndexer(provider);
  const result = await indexer.syncTx(tx);
  assert.equal(result.inserted, 1);
  // sync ซ้ำอีกหลายรอบ — wipe ต้องไม่ลบ row ที่ blockHash ตรงปัจจุบัน
  for (let i = 0; i < 3; i++) {
    await indexer.syncTx(tx);
  }
  const rows = await db.chainEvent.findMany({ where: { txHash: tx } });
  assert.equal(rows.length, 1, 'event survives repeated syncTx');
  assert.equal(rows[0].blockHash, hash);
});

test('indexer: rejects invalid contract address', () => {
  assert.throws(() => new EventIndexer({ db: {}, provider: {}, chainId: 1, contractAddress: 'not-hex' }));
});
