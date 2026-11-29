/**
 * การ์ดเชื่อม MetaMask บนหน้าแรก (/) — ใช้ shared wallet adapter เป็นตัวกลางเดียว
 * Flow: connect (eth_requestAccounts + switch Sepolia) → ลอง SIWE handshake กับ backend
 * ถ้า API ยังไม่พร้อม (ยังไม่ตั้ง VITE_API_URL หรือ /auth/* ล่ม) แสดง
 * "เชื่อม wallet แล้ว (ยังไม่ได้ยืนยันกับเซิร์ฟเวอร์)" — ห้ามปลอมว่า login สำเร็จ
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { connect, mapWalletError, watchWallet, SEPOLIA_CHAIN_ID } from './wallet';
import { authenticate } from '../owner/auth-handshake';
import { shortAddress } from './registry-format';
import { MetaMaskFox } from './icons';

const API_URL = import.meta.env.VITE_API_URL || '';

async function postJson(path, body) {
  const response = await fetch(`${API_URL.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    credentials: 'include',
    signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`API ตอบ ${response.status}`);
  return response.json();
}

export function WalletConnectCard() {
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** verified = SIWE สำเร็จ | unverified = เชื่อมแล้วแต่ยืนยันเซิร์ฟเวอร์ไม่สำเร็จ */
  const [auth, setAuth] = useState({ state: 'unverified', detail: '' });
  const accountRef = useRef('');
  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  // wallet/chain เปลี่ยนที่ไม่ใช่จากปุ่มของเรา → reset กลับต้นไม้เดิม
  const resetForWalletChange = useCallback(async () => {
    try {
      const accounts = await window.ethereum?.request({ method: 'eth_accounts' });
      const chainId = await window.ethereum?.request({ method: 'eth_chainId' });
      const sameAccount = accounts?.[0]?.toLowerCase() === accountRef.current.toLowerCase();
      // chain ต้องตรงเฉพาะเมื่อกำลังเชื่อมอยู่ — ยังไม่เชื่อม (account ว่าง) ให้ข้ามได้
      const sameChain = accountRef.current ? BigInt(chainId) === BigInt(SEPOLIA_CHAIN_ID) : true;
      if (sameAccount && sameChain) return;
    } catch {
      /* อ่านไม่ได้ — ถือว่าเปลี่ยนจริง */
    }
    setAccount('');
    accountRef.current = '';
    setAuth({ state: 'unverified', detail: '' });
    setError('');
  }, []);

  useEffect(() => watchWallet(resetForWalletChange), [resetForWalletChange]);

  async function handleConnect() {
    setBusy(true);
    setError('');
    setAuth({ state: 'unverified', detail: '' });
    try {
      const provider = await connect();
      const signer = await provider.getSigner();
      const address = await signer.getAddress();
      setAccount(address);
      // SIWE เป็นขั้นถัดไปแบบ "พยายาม" — ผลลบกับสถานะเชื่อม wallet ไม่ได้
      try {
        await authenticate({
          account: address,
          chainId: SEPOLIA_CHAIN_ID,
          domain: location.host,
          origin: location.origin,
          requestNonce: (body) => postJson('/auth/nonce', body),
          signMessage: (message) => signer.signMessage(message),
          requestVerify: (body) => postJson('/auth/verify', body),
        });
        setAuth({ state: 'verified', detail: '' });
      } catch (authError) {
        setAuth({
          state: 'unverified',
          detail: API_URL
            ? `ยืนยันกับเซิร์ฟเวอร์ไม่สำเร็จ (${authError.message})`
            : 'ยังไม่ได้ตั้งค่าที่อยู่ API (VITE_API_URL)',
        });
      }
    } catch (e) {
      setError(mapWalletError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h2 className="text-lg font-semibold text-ink">เชื่อม Wallet เพื่อใช้ระบบ</h2>
      <p className="mt-2 text-sm text-muted">
        การยืนยันทั้งหมดเกิดใน extension MetaMask ของคุณ — ระบบไม่รับรองหรือจัดเก็บ private key
        ทุกธุรกรรมต้องกดยืนยันใน Wallet เอง
      </p>
      {account ? (
        <div className="mt-4 space-y-1 text-sm">
          <p>
            <span className="text-muted">Wallet: </span>
            <code className="text-ink" title={account}>{shortAddress(account)}</code>
          </p>
          <p className="text-positive">เครือข่าย: Sepolia (chain 11155111) ✓</p>
          {auth.state === 'verified' ? (
            <p className="text-positive">ยืนยันตัวกับเซิร์ฟเวอร์แล้ว (SIWE)</p>
          ) : (
            <p className="text-pending">
              เชื่อม wallet แล้ว (ยังไม่ได้ยืนยันกับเซิร์ฟเวอร์){auth.detail ? ` — ${auth.detail}` : ''}
            </p>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-transparent bg-action px-5 py-2.5 text-sm font-medium text-white hover:bg-action-deep disabled:opacity-60"
          onClick={handleConnect}
          disabled={busy}
        >
          {busy ? (
            'กำลังเชื่อมต่อ…'
          ) : (
            <>
              <MetaMaskFox /> เชื่อม MetaMask
            </>
          )}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-[#e7cbc2] bg-[#fdf1ed] px-4 py-3 text-sm text-[#9a4e37]">
          {error}
        </p>
      )}
    </div>
  );
}
