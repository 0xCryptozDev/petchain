import test from 'node:test';
import { getApp, assert } from './helper.mjs';
import { ethers } from 'ethers';

const CONTRACT = '0x' + 'ab'.repeat(20);

function makeReceiptProvider({ withReceipt = true, status = 1 }) {
  const iface = new ethers.Interface(['event CardIssued(uint256 indexed petId, uint64 indexed version, address indexed reviewer)']);
  const encoded = iface.encodeEventLog(iface.getEvent('CardIssued'), [5n, 1n, '0x' + '22'.repeat(20)]);
  const log = {
    address: CONTRACT,
    topics: encoded.topics,
    data: encoded.data,
    transactionHash: '0x' + 'fa'.repeat(32),
    blockNumber: 500,
    blockHash: '0x' + 'fb'.repeat(32),
    logIndex: 3,
    index: 3,
  };
  return {
    async getTransactionReceipt(hash) {
      if (!withReceipt) return null;
      if (hash !== log.transactionHash) return null;
      return {
        hash,
        status,
        blockNumber: 500,
        blockHash: log.blockHash,
        from: '0x' + '33'.repeat(20),
        to: CONTRACT,
        gasUsed: 65000n,
        confirmations: 2,
        logs: [log],
      };
    },
    async getBlock(number) {
      return number === 500 ? { hash: log.blockHash, number } : null;
    },
    async getBlockNumber() {
      return 502;
    },
    async getLogs() {
      return [];
    },
  };
}

/** เปิด app บน ephemeral port — คืน close() เพื่อปิด handle กัน runner ค้าง */
async function listenOn(built) {
  const server = built.app.listen(0);
  await new Promise((resolve) => server.on('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const close = () => new Promise((resolve) => server.close(resolve));
  test.after(close);
  return { base, close };
}

test('transactions: invalid hash rejected', async () => {
  const { baseUrl } = await getApp();
  const res = await fetch(`${baseUrl}/transactions/not-a-hash`);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, 'invalid_hash');
});

test('transactions: unknown hash reports unknown without fabricating success', async () => {
  const { db, config } = await getApp();
  const { createApp } = await import('../src/index.js');
  const built = createApp({ db, config, provider: makeReceiptProvider({ withReceipt: false }) });
  const { base } = await listenOn(built);
  const res = await fetch(`${base}/transactions/${'0x' + '00'.repeat(32)}`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'unknown');
});

test('transactions: confirmed receipt returns real fields and indexes events idempotently', async () => {
  const { db, config } = await getApp();
  const { createApp } = await import('../src/index.js');
  const provider = makeReceiptProvider({ withReceipt: true });
  const { base } = await listenOn(createApp({ db, config, provider }));
  const hash = '0x' + 'fa'.repeat(32);
  const res = await fetch(`${base}/transactions/${hash}`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'confirmed');
  assert.equal(body.blockNumber, 500);
  assert.equal(body.gasUsed, '65000');
  assert.equal(body.events.indexed, 1);
  assert.ok(body.confirmations >= 1);
  assert.match(body.note, /finality/);

  // รันซ้ำ — idempotent
  const res2 = await fetch(`${base}/transactions/${hash}`);
  const body2 = await res2.json();
  assert.equal(body2.events.kept, 1);
  assert.equal(body2.events.indexed, 0);

  // failed tx ต้องรายงาน failed ไม่ใช่ confirmed
  const providerFail = makeReceiptProvider({ withReceipt: true, status: 0 });
  const { base: baseFail } = await listenOn(createApp({ db, config, provider: providerFail }));
  const resFail = await fetch(`${baseFail}/transactions/${hash}`);
  const bodyFail = await resFail.json();
  assert.equal(bodyFail.status, 'failed');
});

test('transactions: without RPC returns 503 rpc_unavailable (no fake success)', async () => {
  const { db, config } = await getApp();
  const { createApp } = await import('../src/index.js');
  const { base } = await listenOn(createApp({ db, config: { ...config, rpcUrl: '', contractAddress: '' }, provider: null, indexer: null }));
  const res = await fetch(`${base}/transactions/${'0x' + '01'.repeat(32)}`);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error, 'rpc_unavailable');
});
