import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isFinalTxStatus,
  mapWalletError,
  TX_STATUS_LABELS,
} from '../src/features/shared/wallet.js';

test('mapWalletError จำแนก user rejection (code 4001 / ACTION_REJECTED)', () => {
  assert.equal(mapWalletError({ code: 4001 }).kind, 'rejected');
  assert.equal(mapWalletError({ code: 'ACTION_REJECTED' }).kind, 'rejected');
});

test('mapWalletError จำแนกรายการค้างใน wallet (-32002)', () => {
  assert.equal(mapWalletError({ code: -32002 }).kind, 'pending-request');
});

test('mapWalletError จำแนก ETH ไม่พอจ่าย gas', () => {
  assert.equal(mapWalletError({ code: 'INSUFFICIENT_FUNDS' }).kind, 'insufficient-funds');
  assert.equal(
    mapWalletError({ message: 'insufficient funds for intrinsic transaction cost' }).kind,
    'insufficient-funds',
  );
});

test('mapWalletError จำแนกเครือข่ายผิด', () => {
  assert.equal(mapWalletError({ code: 'UNCONFIGURED_CHAIN' }).kind, 'network');
  assert.equal(mapWalletError({ shortMessage: 'wrong network selected' }).kind, 'network');
});

test('mapWalletError คืนข้อความเดิมเมื่อไม่รู้จัก และไม่ throw กับ error ว่าง', () => {
  const unknown = mapWalletError({ message: 'boom' });
  assert.equal(unknown.kind, 'unknown');
  assert.equal(unknown.message, 'boom');
  assert.equal(mapWalletError({}).kind, 'unknown');
  assert.ok(mapWalletError(null).message.length > 0);
});

test('TX_STATUS_LABELS ครบสถานะตาม Project.md §17.4', () => {
  for (const status of ['Awaiting signature', 'Submitted', 'Confirming', 'Confirmed', 'Replaced', 'Failed', 'Rejected'])
    assert.ok(TX_STATUS_LABELS[status], `ขาดข้อความสถานะ ${status}`);
});

test('isFinalTxStatus ยอมรับเฉพาะสถานะสุดท้าย', () => {
  assert.equal(isFinalTxStatus('Confirmed'), true);
  assert.equal(isFinalTxStatus('Failed'), true);
  assert.equal(isFinalTxStatus('Rejected'), true);
  assert.equal(isFinalTxStatus('Confirming'), false);
  assert.equal(isFinalTxStatus('Awaiting signature'), false);
});
