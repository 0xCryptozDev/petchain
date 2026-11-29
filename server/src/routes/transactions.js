/**
 * Transaction status (Project.md §8, §17.4)
 * GET /transactions/:hash — อ่าน receipt จริงจาก RPC ด้วย ethers JsonRpcProvider
 * พร้อม sync events ของ tx นั้นแบบ idempotent เข้า chain_events
 * ห้ามตอบสถานะสำเร็จจากอย่างอื่นนอกจาก receipt.status === 1
 */
const express = require('express');
const { AppError, asyncHandler } = require('../lib/errors');
const { authenticate } = require('../lib/session');

module.exports = function transactionRoutes(ctx) {
  const { indexer, chainId } = ctx;
  const router = express.Router();

  router.get('/transactions/:hash', asyncHandler(async (req, res) => {
    const { hash } = req.params;
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) {
      throw new AppError(400, 'invalid_hash', 'transaction hash must be 32-byte hex');
    }
    if (!indexer) {
      throw new AppError(503, 'rpc_unavailable', 'SEPOLIA_RPC_URL is not configured — cannot read receipts');
    }
    const result = await indexer.syncTx(hash);
    if (!result || !result.receipt) {
      // อาจยังไม่ถูก mine หรือ RPC ไม่รู้จัก hash นี้
      return res.json({ hash, chainId, status: 'unknown', message: 'receipt not found — transaction may be pending or unknown' });
    }
    const receipt = result.receipt;
    res.json({
      hash: receipt.hash,
      chainId,
      status: receipt.status === 1 ? 'confirmed' : 'failed',
      blockNumber: receipt.blockNumber !== null ? Number(receipt.blockNumber) : null,
      blockHash: receipt.blockHash || null,
      from: receipt.from,
      to: receipt.to,
      gasUsed: receipt.gasUsed !== null && receipt.gasUsed !== undefined ? receipt.gasUsed.toString() : null,
      confirmations: Number(receipt.confirmations || 0),
      // confirmations ไม่ใช่ finality (Project.md §17.4)
      note: 'confirmations are not finality; reorgs may still occur near the chain head',
      events: {
        indexed: result.inserted,
        updated: result.replaced,
        kept: result.kept,
      },
      logs: (receipt.logs || []).map((l) => ({ txHash: l.transactionHash, logIndex: Number(l.index ?? l.logIndex), address: l.address })),
    });
  }));

  return router;
};
