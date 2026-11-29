/**
 * Config — อ่านจาก environment เท่านั้น ห้าม hardcode secret (Project.md §17.2)
 */
const path = require('path');

function loadConfig(env = process.env) {
  const config = {
    env: env.NODE_ENV || 'development',
    port: Number(env.PORT || 3000),
    chainId: Number(env.CHAIN_ID || 11155111),
    rpcUrl: env.SEPOLIA_RPC_URL || '',
    contractAddress: env.CONTRACT_ADDRESS || '',
    deploymentBlock: env.DEPLOYMENT_BLOCK ? Number(env.DEPLOYMENT_BLOCK) : null,
    databaseUrl: env.DATABASE_URL || '',
    chipHmacKey: env.CHIP_HMAC_KEY || '',
    sessionSecret: env.SESSION_SECRET || '',
    appUrl: env.APP_URL || '',
    storageDir: env.STORAGE_DIR || path.resolve(__dirname, '../../storage'),
    sessionTtlHours: Number(env.SESSION_TTL_HOURS || 24),
    nonceTtlMinutes: Number(env.NONCE_TTL_MINUTES || 5),
    indexConfirmations: Number(env.INDEX_CONFIRMATIONS || 2),
    indexReorgWindow: Number(env.INDEX_REORG_WINDOW || 20),
    corsOrigin: env.CORS_ORIGIN || '',
    cookieSecure: env.COOKIE_SECURE === '1',
  };

  const problems = [];
  // Secret บังคับเมื่อรัน production — dev/test ใช้ค่าจาก env เช่นกัน แต่ไม่บังคับเพื่อให้ boot ได้
  if (config.env === 'production') {
    if (!config.chipHmacKey || config.chipHmacKey.length < 32) problems.push('CHIP_HMAC_KEY must be set (>=32 chars) in production');
    if (!config.sessionSecret || config.sessionSecret.length < 32) problems.push('SESSION_SECRET must be set (>=32 chars) in production');
    if (!config.databaseUrl) problems.push('DATABASE_URL must be set');
  }
  if (problems.length) {
    throw new Error('Config error:\n- ' + problems.join('\n- '));
  }
  return config;
}

module.exports = { loadConfig };
