/**
 * Session — token สุ่ม (ไม่ใช่ JWT ที่ฝังข้อมูล) เก็บ sha256 hash ใน DB
 * role ตรวจจาก DB ทุก request ไม่เชื่อ client (Project.md §8)
 * - cookie HttpOnly (browser) หรือ Authorization: Bearer (test/tooling)
 * - เมื่อ auth ผ่าน cookie: mutating request ต้องส่ง X-CSRF-Token ให้ตรง session
 */
const crypto = require('crypto');
const { AppError } = require('./errors');

const SESSION_COOKIE = 'petchain_session';

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

async function createSession({ db, user, address, ttlHours }) {
  const token = newToken();
  const csrfToken = newToken();
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);
  const session = await db.session.create({
    data: {
      userId: user.id,
      tokenHash: sha256(token),
      csrfTokenHash: sha256(csrfToken),
      address,
      role: user.role,
      expiresAt,
    },
  });
  return { session, token, csrfToken, expiresAt };
}

function sessionCookieHeader(token, { ttlHours, secure }) {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${ttlHours * 3600}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearSessionCookieHeader() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function extractToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE]) return { token: cookies[SESSION_COOKIE], via: 'cookie' };
  const auth = req.headers.authorization;
  if (auth && /^Bearer\s+[A-Za-z0-9]+$/.test(auth)) return { token: auth.slice(7).trim(), via: 'bearer' };
  return null;
}

/**
 * middleware factory: authenticate() = optional, authenticate({ required: true, roles: ['VET'] })
 * เติม req.auth = { userId, address, role, sessionId, via }
 */
function authenticate({ required = false, roles = null } = {}) {
  const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  return async (req, res, next) => {
    try {
      const found = extractToken(req);
      if (!found) {
        if (required) throw new AppError(401, 'unauthorized', 'sign in required');
        return next();
      }
      const { token, via } = found;
      const session = await req.db.session.findUnique({
        where: { tokenHash: sha256(token) },
        include: { user: true },
      });
      if (!session || session.revokedAt || session.expiresAt < new Date()) {
        if (required) throw new AppError(401, 'unauthorized', 'session invalid or expired');
        return next();
      }
      if (session.user.status !== 'active') {
        if (required) throw new AppError(403, 'account_suspended', 'account is not active');
        return next();
      }
      // CSRF: เฉพาะเมื่อ auth ผ่าน cookie (bearer token ผูก client เอง)
      if (via === 'cookie' && MUTATING.has(req.method)) {
        const provided = req.headers['x-csrf-token'];
        if (!provided || sha256(String(provided)) !== session.csrfTokenHash) {
          throw new AppError(403, 'csrf_failed', 'missing or invalid X-CSRF-Token');
        }
      }
      // role จาก DB เสมอ — user.role ปัจจุบัน ไม่ใช่ snapshot ตอน login
      const role = session.user.role;
      if (roles && !roles.includes(role)) {
        throw new AppError(403, 'forbidden', `requires role: ${roles.join(' or ')}`);
      }
      req.auth = {
        sessionId: session.id,
        userId: session.user.id,
        address: session.address,
        role,
        via,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  SESSION_COOKIE,
  sha256,
  createSession,
  sessionCookieHeader,
  clearSessionCookieHeader,
  authenticate,
};
