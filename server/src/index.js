/**
 * PetChain API — Express + Prisma (Project.md §8, §11)
 * ผู้รับผิดชอบ: kanakarn (branch kanakarn/backend)
 *
 * หลักการสำคัญ (Project.md §8, §11):
 * - API เตรียมข้อมูล/หลักฐานเท่านั้น — การเปลี่ยนสถานะบน Chain ต้องลงนามผ่าน Wallet
 *   ดังนั้น "API success" ไม่เท่ากับ "transaction success" ต้องรอ receipt จริง
 * - Auth ด้วย nonce แบบใช้ครั้งเดียว + ข้อความลงนามที่ผูก domain, chain ID, expiry
 * - ไม่เชื่อ role ที่ส่งมาจาก frontend — ตรวจจาก session + ฐานข้อมูล
 * - ห้ามเปิดเผยข้อมูลส่วนตัวใน API สาธารณะ
 */
const express = require('express');
const cors = require('cors');
const { ethers } = require('ethers');

const { loadConfig } = require('./config');
const { getDb } = require('./db');
const { errorHandler, notFoundHandler } = require('./lib/errors');
const { ensureStorageDir } = require('./lib/evidence-store');
const { EventIndexer } = require('./services/indexer');

const authRoutes = require('./routes/auth');
const petRoutes = require('./routes/pets');
const vetRoutes = require('./routes/vet');
const adminRoutes = require('./routes/admin');
const disputeRoutes = require('./routes/disputes');
const publicRoutes = require('./routes/public');
const transactionRoutes = require('./routes/transactions');

/**
 * สร้าง express app — แยกจาก listen เพื่อให้ node --test ใช้ได้
 * @param {object} [overrides] — inject db/provider/indexer สำหรับ test
 */
function createApp(overrides = {}) {
  const config = overrides.config || loadConfig(process.env);
  const db = overrides.db || getDb();
  if (!overrides.db) ensureStorageDir(config.storageDir);

  // JsonRpcProvider — สร้างเมื่อมี RPC + contract address เท่านั้น
  let provider = overrides.provider || null;
  if (!provider && config.rpcUrl && config.contractAddress) {
    provider = new ethers.JsonRpcProvider(config.rpcUrl, config.chainId, { staticNetwork: true });
  }
  let indexer = overrides.indexer || null;
  if (!indexer && provider && config.contractAddress) {
    indexer = new EventIndexer({
      db,
      provider,
      chainId: config.chainId,
      contractAddress: config.contractAddress,
      deploymentBlock: config.deploymentBlock,
      confirmations: config.indexConfirmations,
      reorgWindow: config.indexReorgWindow,
    });
  }
  const ctx = { db, config, provider, indexer };

  const app = express();
  app.use(cors({
    origin: config.corsOrigin || true, // dev: reflect origin; production: ตั้ง CORS_ORIGIN จำเพาะ
    credentials: true,
  }));
  // evidence อนุญาต 10MB (lib/evidence-store.js MAX_BYTES) — base64 บวม ~1.37x + JSON envelope
  // จึงตั้ง body limit ให้พอกับไฟล์เต็มขนาด ไม่ให้ express ตัดก่อน validator
  app.use(express.json({ limit: '16mb' }));
  // db/config ให้ middleware ทุกตัวเข้าถึงผ่าน req
  app.use((req, _res, next) => {
    req.db = db;
    req.config = config;
    next();
  });

  // --- Health ---
  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      chainId: config.chainId,
      contract: config.contractAddress || null,
      indexer: indexer ? 'ready' : 'disabled (no RPC/contract configured)',
    });
  });

  app.use(authRoutes(ctx));
  app.use(petRoutes(ctx));
  app.use(vetRoutes(ctx));
  app.use(adminRoutes(ctx));
  app.use(disputeRoutes(ctx));
  app.use(publicRoutes(ctx));
  app.use(transactionRoutes(ctx));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, config, db, provider, indexer };
}

module.exports = { createApp };

if (require.main === module) {
  const { app, config, indexer } = createApp();
  const port = config.port;
  app.listen(port, () => {
    console.log(`PetChain API listening on http://localhost:${port}`);
    console.log(`chainId=${config.chainId} contract=${config.contractAddress || '(not set)'}`);
    console.log(`indexer=${indexer ? 'ready' : 'disabled'}`);
  });
}
