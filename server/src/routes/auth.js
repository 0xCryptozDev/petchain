/**
 * Auth routes — wallet signature (Project.md §8, §11; docs/vet-admin-integration.md)
 * POST /auth/nonce  → {nonce, message}
 * POST /auth/verify → session cookie HttpOnly + {csrfToken, walletAddress, role, expiresAt}
 * POST /auth/logout → revoke session
 * หลักการ: nonce ใช้ครั้งเดียว, มี expiry, message ผูก domain+chainId;
 * role มาจาก DB เสมอ ห้ามรับจาก client
 */
const express = require('express');
const { ethers } = require('ethers');
const { z } = require('zod');
const { AppError, asyncHandler } = require('../lib/errors');
const { buildSignInMessage, parseSignInMessage, assertValidAddress, randomNonce } = require('../lib/auth-message');
const { createSession, sessionCookieHeader, clearSessionCookieHeader, authenticate } = require('../lib/session');

const nonceBodySchema = z.object({
  address: z.string(),
  chainId: z.number().int().optional(),
  domain: z.string().max(255).optional(),
});

const verifyBodySchema = z.object({
  message: z.string(),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/, 'signature must be 65-byte hex'),
});

function requestDomain(req, config) {
  if (config.appUrl) return config.appUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const host = req.headers.host || 'localhost';
  return host;
}

function ensureUser(db, address) {
  return db.user.upsert({
    where: { walletAddress: address },
    update: {},
    create: { walletAddress: address, role: 'OWNER', status: 'active' },
  });
}

module.exports = function authRoutes(ctx) {
  const { db, config } = ctx;
  const router = express.Router();

  router.post('/auth/nonce', asyncHandler(async (req, res) => {
    const parsed = nonceBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'invalid_body', 'body must be {address, chainId?, domain?}', parsed.error.flatten().fieldErrors);
    }
    const address = assertValidAddress(parsed.data.address);
    if (parsed.data.chainId !== undefined && parsed.data.chainId !== config.chainId) {
      throw new AppError(400, 'wrong_chain', `PetChain runs on chainId ${config.chainId} (Sepolia)`);
    }
    const domain = requestDomain(req, config);
    const nonce = randomNonce();
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + config.nonceTtlMinutes * 60 * 1000);
    const message = buildSignInMessage({
      domain,
      address,
      chainId: config.chainId,
      nonce,
      issuedAt: issuedAt.toISOString(),
      expirationTime: expiresAt.toISOString(),
    });
    await db.authNonce.create({
      data: { address, nonce, message, domain, chainId: config.chainId, issuedAt, expiresAt },
    });
    res.json({ nonce, message, expiresAt: expiresAt.toISOString() });
  }));

  router.post('/auth/verify', asyncHandler(async (req, res) => {
    const parsed = verifyBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'invalid_body', 'body must be {message, signature}', parsed.error.flatten().fieldErrors);
    }
    const { message, signature } = parsed.data;
    const msg = parseSignInMessage(message);

    // 1) nonce ต้องมีจริง ยังไม่ใช้ และไม่หมดอายุ + message ตรงฉบับที่ server ออก
    const record = await db.authNonce.findUnique({ where: { nonce: msg.nonce } });
    if (!record) throw new AppError(401, 'nonce_unknown', 'nonce not found — request a new one');
    if (record.usedAt) throw new AppError(401, 'nonce_replayed', 'nonce already used');
    if (record.expiresAt < new Date()) throw new AppError(401, 'nonce_expired', 'nonce expired — request a new one');
    if (record.message !== message) throw new AppError(401, 'message_mismatch', 'message does not match issued nonce message');
    if (msg.chainId !== config.chainId) throw new AppError(401, 'wrong_chain', `message chainId must be ${config.chainId}`);
    if (msg.domain !== record.domain) throw new AppError(401, 'domain_mismatch', 'message domain mismatch');
    if (record.expiresAt.getTime() !== msg.expirationTime.getTime()) {
      throw new AppError(401, 'message_mismatch', 'expiration time mismatch');
    }

    // 2) ตรวจลายเซ็น — recover address แล้วเทียบกับ message
    let recovered;
    try {
      recovered = ethers.verifyMessage(message, signature);
    } catch {
      throw new AppError(401, 'invalid_signature', 'signature verification failed');
    }
    if (recovered !== msg.address || recovered !== record.address) {
      throw new AppError(401, 'invalid_signature', 'signer does not match message address');
    }

    // 3) เช็คสถานะบัญชีก่อน burn nonce — บัญชีถูกระงับต้องไม่เสีย nonce
    const user = await ensureUser(db, recovered);
    if (user.status !== 'active') throw new AppError(403, 'account_suspended', 'account is not active');

    // 4) burn nonce แบบ atomic (กัน TOCTOU: verify พร้อมกัน 2 ครั้งได้ session คนละอัน)
    //    + สร้าง session ใน transaction เดียวกัน — role จาก DB เสมอ
    const sessionData = await db.$transaction(async (tx) => {
      const burned = await tx.authNonce.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (burned.count !== 1) {
        throw new AppError(401, 'nonce_replayed', 'nonce already used');
      }
      return createSession({ db: tx, user, address: recovered, ttlHours: config.sessionTtlHours });
    });
    const { token, csrfToken, expiresAt } = sessionData;
    res.setHeader('Set-Cookie', sessionCookieHeader(token, { ttlHours: config.sessionTtlHours, secure: config.cookieSecure }));
    res.json({ csrfToken, walletAddress: recovered, role: user.role, expiresAt: expiresAt.toISOString() });
  }));

  router.post('/auth/logout', authenticate({ required: true }), asyncHandler(async (req, res) => {
    await db.session.update({ where: { id: req.auth.sessionId }, data: { revokedAt: new Date() } });
    res.setHeader('Set-Cookie', clearSessionCookieHeader());
    res.json({ ok: true });
  }));

  return router;
};

module.exports.ensureUser = ensureUser;
