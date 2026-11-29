/**
 * SIWE handshake ฝั่ง Owner — ขั้นตอนเดียวกับ admin live service
 * (docs/vet-admin-integration.md): /auth/nonce → ตรวจข้อความ → signMessage → /auth/verify → csrfToken
 * ผ่าน dependency injection ทั้งหมด เพื่อ node --test ด้วย mock ได้
 * หมายเหตุ: ยังไม่ได้เทสต์กับ backend จริง (kanakarn ยัง implement `/auth/*` — 501 อยู่)
 */
import { validateChallenge } from '../admin/auth-message.js';

/**
 * @param {object} args
 * @param {string} args.account  checksum address ของ wallet
 * @param {bigint|number} args.chainId chain ปัจจุบัน (ต้องเป็น Sepolia แล้ว)
 * @param {string} args.domain  location.host
 * @param {string} args.origin  location.origin
 * @param {(body: object) => Promise<{nonce: string, message: string}>} args.requestNonce   POST /auth/nonce
 * @param {(message: string) => Promise<string>} args.signMessage                            signer.signMessage
 * @param {(body: object) => Promise<{csrfToken: string}>} args.requestVerify               POST /auth/verify
 * @param {() => Promise<boolean>} [args.isUnchanged]  คืน false เมื่อ wallet/chain เปลี่ยนระหว่างทาง
 * @returns {Promise<string>} csrfToken
 */
export async function authenticate({
  account,
  chainId,
  domain,
  origin,
  requestNonce,
  signMessage,
  requestVerify,
  isUnchanged = async () => true,
}) {
  const challenge = await requestNonce({ address: account, chainId: Number(chainId), domain });
  // Backend ต้องเป็นผู้สร้างข้อความ SIWE และตรวจลายเซ็น/nonce/expire เอง
  validateChallenge(challenge, { host: domain, origin, account });
  if (!(await isUnchanged()))
    throw new Error('Wallet หรือเครือข่ายเปลี่ยนก่อนลงนาม กรุณาเชื่อมต่อใหม่');
  const signature = await signMessage(challenge.message);
  if (!(await isUnchanged()))
    throw new Error('Wallet หรือเครือข่ายเปลี่ยนระหว่างลงนาม กรุณาเชื่อมต่อใหม่');
  const auth = await requestVerify({ message: challenge.message, signature });
  if (typeof auth?.csrfToken !== 'string' || !auth.csrfToken)
    throw new Error('Session จาก API ไม่ครบถ้วน กรุณาลองอีกครั้ง');
  return auth.csrfToken;
}
