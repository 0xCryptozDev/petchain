/**
 * หน้า /deploy — deploy PetChain ขึ้น Sepolia ด้วยการลงนามใน MetaMask เท่านั้น
 * สำหรับผู้ดูแลระบบ/ทีม — ไม่มี private key ในโค้ดทุกกรณี (eth_sendTransaction ผ่าน extension)
 * Logic สุทธิแยกไว้ที่ deploy-core.js (node --test ยืนยัน) — ไฟล์นี้คือ view + จัด state machine
 * artifact.json ถูก compile ล่วงหน้าด้วย scripts/build-artifact.mjs และ commit มากับ repo
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserProvider, formatEther, formatUnits } from 'ethers';
import { connect, etherscanAddressUrl, etherscanTxUrl, mapWalletError, SEPOLIA_CHAIN_ID, watchWallet } from '../shared/wallet';
import { shortAddress } from '../shared/registry-format';
import { MetaMaskFox, WarningIcon } from '../shared/icons';
import { useDemoMode } from '../shared/use-demo-mode';
import { MIN_DEPLOY_ETH, MIN_DEPLOY_WEI, estimateRequiredWei, canDeployTransition, buildDeployData, checkBalance, resolveContractAddress, validateArtifact, validateCommittee } from './deploy-core';
import artifact from './artifact.json';

const initialCommittee = ['', '', ''];

export function DeployPage() {
  const artifactInfo = useMemo(() => validateArtifact(artifact), []);
  // หน้านี้เป็นของจริงเสมอ (ยิง tx ผ่าน wallet) — demo ไม่มีผล จึงแค่บอกผู้ใช้ชัด ๆ ไม่ปลอม tx ใด ๆ
  const demo = useDemoMode();
  const [phase, setPhase] = useState('idle');
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  /** เปลี่ยนสถานะเฉพาะทางที่ตารางอนุญาต — กัน set ข้ามทางโดยพลการ (คืน false ถ้าทางไม่เปิด) */
  const transition = useCallback((to) => {
    if (!canDeployTransition(phaseRef.current, to)) return false;
    phaseRef.current = to;
    setPhase(to);
    return true;
  }, []);

  const [wallet, setWallet] = useState({ account: '', balance: 0n });
  const walletRef = useRef(wallet);
  useEffect(() => {
    walletRef.current = wallet;
  }, [wallet]);
  const [committee, setCommittee] = useState(initialCommittee);
  const [tx, setTx] = useState(null); // { hash }
  const [result, setResult] = useState(null); // { address, hash } — จาก receipt จริงเท่านั้น
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const committeeCheck = useMemo(() => validateCommittee(committee), [committee]);
  const [estimate, setEstimate] = useState(null); // {requiredWei, gasUnits, maxFeeGwei} | {requiredWei:null, error}
  // เกณฑ์จริง = floor (MIN_DEPLOY_WEI) กับค่าประมาณการจาก RPC อันที่สูงกว่า (cryptoz-review ข้อ 1)
  const gateWei = estimate?.requiredWei && estimate.requiredWei > MIN_DEPLOY_WEI ? estimate.requiredWei : MIN_DEPLOY_WEI;
  const balanceCheck = checkBalance(wallet.balance, gateWei);
  const walletReady = Boolean(wallet.account) && balanceCheck.ok;

  // ประมาณการค่า gas จริงจาก RPC (estimateGas + getFeeData +20% buffer) — ทำเมื่อกรอกกรรมการถูกต้องเท่านั้น
  useEffect(() => {
    if (!wallet.account || !artifactInfo.ok || !committeeCheck.ok) {
      setEstimate(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = buildDeployData(artifact, committee);
        const provider = new BrowserProvider(window.ethereum); // อ่านอย่างเดียว ไม่เปิด popup
        const [gas, fee] = await Promise.all([
          provider.estimateGas({ from: wallet.account, data }),
          provider.getFeeData(),
        ]);
        if (!fee?.maxFeePerGas) throw new Error('RPC ไม่ให้ค่า fee ประมาณการไม่ได้');
        const requiredWei = estimateRequiredWei(gas, fee.maxFeePerGas);
        if (!requiredWei) throw new Error('คำนวณค่า gas จาก RPC ไม่ได้');
        if (!cancelled)
          setEstimate({
            requiredWei,
            gasUnits: gas.toString(),
            maxFeeGwei: formatUnits(fee.maxFeePerGas, 'gwei'),
          });
      } catch (e) {
        // ประมาณการไม่สำเร็จ → ใช้ floor แทน และบอกผู้ใช้ว่าตัวเลขอาจต่ำกว่าจริง
        if (!cancelled) setEstimate({ requiredWei: null, error: e.message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet.account, artifactInfo, committeeCheck, committee]);

  const busy = ['connecting', 'validate-committee', 'waiting-sign', 'pending'].includes(phase);
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const resetAll = useCallback(() => {
    setWallet({ account: '', balance: 0n });
    setTx(null);
    setResult(null);
    setError('');
    setCopied(false);
    transition('idle');
  }, [transition]);

  const resetForWalletChange = useCallback(async () => {
    // chainChanged จาก switchToSepolia ของเราเองมาหลัง connect resolve ได้ —
    // ข้าม event ของตัวเองระหว่าง busy และ event ที่ account/chain ยังเท่าเดิม (pattern เดียวกับ OwnerApp)
    if (busyRef.current) return;
    try {
      const accounts = await window.ethereum.request({ method: 'eth_accounts' });
      const chainId = await window.ethereum.request({ method: 'eth_chainId' });
      const same = walletRef.current.account
        ? accounts[0]?.toLowerCase() === walletRef.current.account.toLowerCase() &&
          BigInt(chainId) === BigInt(SEPOLIA_CHAIN_ID)
        : false;
      if (same) return;
    } catch {
      // อ่านค่าไม่ได้ — ถือว่าเปลี่ยนจริงแล้ว reset ตามปกติ
    }
    resetAll();
  }, [resetAll]);

  // wallet/chain เปลี่ยนระหว่างอยู่หน้านี้ → ทุกอย่างต้องเริ่มใหม่ (deploy ครึ่งทางไม่ได้)
  useEffect(() => watchWallet(resetForWalletChange), [resetForWalletChange]);

  async function handleConnect() {
    setError('');
    if (!transition('connecting')) return;
    try {
      const provider = await connect(); // eth_requestAccounts → switch Sepolia → ตรวจ chainId
      const signer = await provider.getSigner();
      const account = await signer.getAddress();
      const balance = await provider.getBalance(account);
      setWallet({ account, balance });
      transition('ready');
    } catch (e) {
      setError(mapWalletError(e).message);
      transition('failed');
    }
  }

  async function handleDeploy() {
    setError('');
    setCopied(false);
    // failed → กดใหม่ได้ โดยเดินกลับผ่าน ready ตามตาราง transition
    transition('ready');
    // cryptoz-review (เสริม): transition ล้มเหลว (state ไม่อนุญาต) = หยุดทันที ไม่ไปต่อ
    if (!transition('validate-committee')) return;
    let data;
    try {
      data = buildDeployData(artifact, committee);
    } catch (e) {
      setError(e.message);
      transition('failed');
      return;
    }
    if (!artifactInfo.ok || !committeeCheck.ok || !walletReady) {
      setError('เงื่อนไขก่อน deploy ยังไม่ครบ กรุณาตรวจรายการตรวจสอบด้านบน');
      transition('failed');
      return;
    }
    transition('waiting-sign');
    try {
      const provider = await connect(); // ยืนยันซ้ำว่ายังอยู่ Sepolia ก่อนส่ง
      const signer = await provider.getSigner();
      // MetaMask popup ที่นี่ — to ไม่กำหนด = สร้าง contract, data = bytecode + encoded committee
      const sent = await signer.sendTransaction({ data });
      setTx({ hash: sent.hash });
      transition('pending');
      const receipt = await sent.wait(1);
      // ไม่มี receipt (status != 1) = ไม่แสดง address เด็ดขาด
      const address = resolveContractAddress(receipt);
      setResult({ address, hash: receipt.hash });
      transition('confirmed');
    } catch (e) {
      setError(mapWalletError(e).message);
      transition('failed');
    }
  }

  async function handleCopy(address) {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const estimateValue = estimate?.requiredWei
    ? `${formatEther(estimate.requiredWei)} ETH (gas ${estimate.gasUnits} × ${estimate.maxFeeGwei} gwei +20%)`
    : estimate?.error
      ? `ใช้ขั้นต่ำ ${MIN_DEPLOY_ETH} ETH (${estimate.error})`
      : '—';
  const checks = [
    { ok: Boolean(wallet.account), label: 'เชื่อม MetaMask แล้ว', value: wallet.account ? shortAddress(wallet.account) : 'ยังไม่เชื่อม' },
    { ok: Boolean(wallet.account), label: 'เครือข่าย Sepolia (11155111)', value: wallet.account ? 'Sepolia ✓' : '—' },
    { ok: balanceCheck.ok, label: `ETH พอสำหรับค่า gas (ขั้นต่ำ ${MIN_DEPLOY_ETH} + ประมาณการจาก RPC)`, value: wallet.account ? balanceCheck.label : '—', extra: estimateValue },
    { ok: artifactInfo.ok, label: `artifact ถูกต้อง (${artifactInfo.bytecodeBytes} bytes, solc-js ล่วงหน้า)`, value: artifactInfo.ok ? 'ผ่าน' : 'ไม่ผ่าน' },
    { ok: committeeCheck.ok, label: 'กรรมการ 3 ที่อยู่ ถูก format ไม่ซ้ำ ไม่เป็นศูนย์', value: committeeCheck.ok ? 'ผ่าน' : 'ยังไม่ครบ' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <p className="inline-flex items-center gap-1.5 rounded-full border border-[#e7cbc2] bg-[#fdf1ed] px-3 py-1 text-xs font-medium text-[#9a4e37]">
        <WarningIcon /> สำหรับผู้ดูแลระบบ — หน้านี้ deploy Contract จริงขึ้น Sepolia และใช้ gas ของ wallet คุณ
      </p>
      {demo && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-[#e9dcc0] bg-[#faf3e2] px-4 py-3 text-sm text-[#876322]"
        >
          โหมดสาธิต — หน้า Deploy ใช้กับ wallet จริงเท่านั้น ทุกธุรกรรมบนหน้านี้เป็นธุรกรรมจริง
          และไม่มีผลอะไรเปลี่ยนในโหมดสาธิต
        </p>
      )}
      <h1 className={demo ? 'mt-2 text-[32px] font-medium leading-tight' : 'mt-3 text-[32px] font-medium leading-tight'}>
        Deploy PetChain ด้วย MetaMask
      </h1>
      <p className="mt-2 max-w-[65ch] text-muted">
        คอมไพล์เสร็จล่วงหน้าด้วย <code>scripts/build-artifact.mjs</code> (solc-js 0.8.28, optimizer
        200 runs, evmVersion paris เดียวกับ harness) — หน้านี้แค่ส่ง bytecode ให้ MetaMask ของคุณลงนาม
        ระบบไม่มี private key และไม่เคยเห็นคำลับของ wallet
      </p>

      {/* ขั้นที่ 1 — เชื่อม wallet */}
      <section className="mt-8 rounded-2xl border border-line bg-surface p-6" aria-labelledby="deploy-step-1">
        <h2 id="deploy-step-1" className="text-lg font-semibold">ขั้นที่ 1 · เชื่อม Wallet</h2>
        {wallet.account ? (
          <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">Wallet</dt>
              <dd><code className="text-ink" title={wallet.account}>{shortAddress(wallet.account)}</code></dd>
            </div>
            <div>
              <dt className="text-muted">เครือข่าย</dt>
              <dd className="text-positive">Sepolia ✓</dd>
            </div>
            <div>
              <dt className="text-muted">ETH (แสดงยอดจริง)</dt>
              <dd className={balanceCheck.ok ? 'text-ink' : 'text-negative'}>{balanceCheck.label}</dd>
            </div>
          </dl>
        ) : (
          <button
            type="button"
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-transparent bg-action px-5 py-2.5 text-sm font-medium text-white hover:bg-action-deep"
            onClick={handleConnect}
            disabled={busy}
          >
            {phase === 'connecting' ? (
              'กำลังเชื่อมต่อ…'
            ) : (
              <>
                <MetaMaskFox /> เชื่อม MetaMask
              </>
            )}
          </button>
        )}
      </section>

      {/* ขั้นที่ 2 — กรรมการ */}
      <section className="mt-4 rounded-2xl border border-line bg-surface p-6" aria-labelledby="deploy-step-2">
        <h2 id="deploy-step-2" className="text-lg font-semibold">ขั้นที่ 2 · กรรมการ 3 คน (constructor args)</h2>
        <p className="mt-2 text-sm text-muted">
          PetChain ต้องตั้งคณะกรรมการ 3 ที่อยู่ตอน deploy (แก้ทีหลังต้องผ่าน governance ทั้งระบบ —
          ตรวจทานดี ๆ ก่อนกด) ผู้ deploy ได้สิทธิ์ DEFAULT_ADMIN_ROLE + ADMIN_ROLE อัตโนมัติ
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {committee.map((value, index) => {
            const single = committeeCheck.checksummed[index];
            return (
              <label key={index} className="block text-sm">
                <span className="mb-1 block text-muted">กรรมการคนที่ {index + 1}</span>
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck="false"
                  placeholder="0x…"
                  className="w-full rounded-[10px] border border-line bg-[#fffaf4] px-3 py-2.5 font-mono text-sm text-ink focus:border-action focus:outline-none"
                  value={value}
                  onChange={(e) => {
                    const next = [...committee];
                    next[index] = e.target.value.trim();
                    setCommittee(next);
                  }}
                  disabled={busy || phase === 'pending' || phase === 'confirmed'}
                />
                {single && (
                  <span className="mt-1 block font-mono text-xs text-positive" title={single}>
                    ยืนยัน: {shortAddress(single)}
                  </span>
                )}
              </label>
            );
          })}
        </div>
        {committeeCheck.errors.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-negative">
            {committeeCheck.errors.map((message) => (
              <li key={message}>• {message}</li>
            ))}
          </ul>
        )}
      </section>

      {/* ขั้นที่ 3 — ตรวจสอบก่อน deploy */}
      <section className="mt-4 rounded-2xl border border-line bg-surface p-6" aria-labelledby="deploy-step-3">
        <h2 id="deploy-step-3" className="text-lg font-semibold">ขั้นที่ 3 · ตรวจสอบก่อนกด</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {checks.map((check) => (
            <li key={check.label} className="flex flex-wrap items-center justify-between gap-2">
              <span className={check.ok ? 'text-ink' : 'text-muted'}>
                {check.ok ? '✓' : '○'} {check.label}
              </span>
              <span className="font-mono text-xs text-muted">{check.value}</span>
            </li>
          ))}
        </ul>
        {estimate && (
          <p className="mt-2 font-mono text-xs text-muted">ค่า gas ประมาณการ: {estimateValue}</p>
        )}
        <button
          type="button"
          className="mt-5 inline-flex min-h-11 items-center rounded-[10px] border border-transparent bg-action px-5 py-2.5 text-sm font-medium text-white hover:bg-action-deep disabled:cursor-not-allowed disabled:opacity-50"
          onClick={handleDeploy}
          disabled={busy || !artifactInfo.ok || !committeeCheck.ok || !walletReady}
        >
          {phase === 'validate-committee' && 'กำลังตรวจข้อมูล…'}
          {phase === 'waiting-sign' && 'รอลงนามใน MetaMask…'}
          {phase === 'pending' && 'ส่งแล้ว รอ receipt…'}
          {['idle', 'connecting', 'ready', 'failed', 'confirmed'].includes(phase) &&
            (result || tx ? 'Deploy อีกครั้ง (สร้าง contract ใหม่)' : 'Deploy ด้วย MetaMask')}
        </button>
        <p className="mt-2 text-xs text-muted">
          กดแล้ว MetaMask จะเปิดหน้าต่างยืนยัน — อ่านรายละเอียดและกดยืนยันใน extension เท่านั้น
        </p>
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-[#e7cbc2] bg-[#fdf1ed] px-4 py-3 text-sm text-[#9a4e37]">
          {error}
        </p>
      )}

      {/* สถานะธุรกรรม — hash แสดงเมื่อ wallet คืนจริงเท่านั้น */}
      {tx?.hash && (
        <div role="status" aria-live="polite" className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <span className="font-medium text-muted">
            {phase === 'pending' ? 'ส่งธุรกรรมแล้ว กำลังรอ receipt (1 confirmation)' : 'ธุรกรรม'} ·{' '}
          </span>
          <a href={etherscanTxUrl(tx.hash)} target="_blank" rel="noreferrer" className="underline">
            tx {shortAddress(tx.hash)} บน Etherscan
          </a>
        </div>
      )}

      {/* ผลลัพธ์ — แสดง address เฉพาะมี receipt จริง (phase confirmed) */}
      {phase === 'confirmed' && result && (
        <div role="status" className="mt-4 rounded-xl border border-[#c6d9cc] bg-[#f2f7f3] px-4 py-4 text-sm text-[#356a47]">
          <p className="font-medium">Deploy สำเร็จ — PetChain อยู่ที่</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <a href={etherscanAddressUrl(result.address)} target="_blank" rel="noreferrer" className="font-mono text-base underline">
              {result.address}
            </a>
            <button
              type="button"
              className="inline-flex min-h-9 items-center rounded-[10px] border border-line bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#faf3ea]"
              onClick={() => handleCopy(result.address)}
            >
              {copied ? 'คัดลอกแล้ว ✓' : 'คัดลอก address'}
            </button>
            <button
              type="button"
              className="inline-flex min-h-9 items-center rounded-[10px] border border-line bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#faf3ea]"
              onClick={() => navigator.clipboard.writeText(result.hash)}
            >
              คัดลอก tx hash
            </button>
          </div>
          <p className="mt-2 text-xs">
            นำ address นี้ไปใส่ deployment manifest (<code>VITE_CONTRACT_ADDRESS</code>) — จนกว่าจะตั้งค่า หน้า Owner/Admin ยังใช้จริงไม่ได้
          </p>
        </div>
      )}
    </div>
  );
}
