/**
 * ข้อความลงนามสำหรับ login — EIP-4361 (SIWE) แบบย่อ
 * ผูก domain + chainId + address + nonce + Issued/Expiration Time (Project.md §8)
 */
const crypto = require('crypto');
const { ethers } = require('ethers');
const { AppError } = require('./errors');

const NONCE_RE = /^[A-Za-z0-9]{8,32}$/;

function randomNonce() {
  // 12 ตัวอักษร/ตัวเลข ตามแนว EIP-4361
  return crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, '').padEnd(12, '0').slice(0, 12);
}

function buildSignInMessage({ domain, address, chainId, nonce, issuedAt, expirationTime, statement }) {
  return [
    `${domain} wants you to sign in with your Ethereum account:`,
    ethers.getAddress(address),
    '',
    statement || 'Sign in to PetChain — pet identity registry on Sepolia.',
    '',
    `URI: https://${domain}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
    '',
  ].join('\n');
}

/**
 * Parse และตรวจข้อความที่ frontend ส่งกลับมา
 * คืน { address (checksum), nonce, chainId, domain, expirationTime }
 */
function parseSignInMessage(message) {
  if (typeof message !== 'string' || message.length > 4096) {
    throw new AppError(400, 'invalid_message', 'message must be a sign-in text under 4096 chars');
  }
  const get = (field) => {
    const m = message.match(new RegExp(`^${field}: (.*)$`, 'm'));
    return m ? m[1].trim() : null;
  };
  const accountLine = message.split('\n')[1];
  const domainLine = message.split('\n')[0];
  const domain = domainLine ? domainLine.replace(/ wants you to sign in with your Ethereum account:$/, '') : null;
  const nonce = get('Nonce');
  const chainId = Number(get('Chain ID'));
  const expirationTime = get('Expiration Time');
  const issuedAt = get('Issued At');
  const uri = get('URI');

  if (!domain || !accountLine || !NONCE_RE.test(nonce || '')) {
    throw new AppError(400, 'invalid_message', 'message is not a valid PetChain sign-in message');
  }
  let address;
  try {
    address = ethers.getAddress(accountLine.trim());
  } catch {
    throw new AppError(400, 'invalid_message', 'message contains an invalid address');
  }
  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new AppError(400, 'invalid_message', 'message has invalid Chain ID');
  }
  const exp = new Date(expirationTime || '');
  if (Number.isNaN(exp.getTime())) {
    throw new AppError(400, 'invalid_message', 'message has invalid Expiration Time');
  }
  const issued = issuedAt ? new Date(issuedAt) : null;
  if (issued && Number.isNaN(issued.getTime())) {
    throw new AppError(400, 'invalid_message', 'message has invalid Issued At');
  }
  return { address, nonce, chainId, domain, expirationTime: exp, issuedAt: issued, uri };
}

function assertValidAddress(raw) {
  if (typeof raw !== 'string') throw new AppError(400, 'invalid_address', 'address is required');
  try {
    return ethers.getAddress(raw);
  } catch {
    throw new AppError(400, 'invalid_address', 'address is not a valid Ethereum address');
  }
}

module.exports = { randomNonce, buildSignInMessage, parseSignInMessage, assertValidAddress, NONCE_RE };
