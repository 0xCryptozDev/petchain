import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { createDemoService } from './demo';
import { createLiveService } from './live';
import { watchWallet, mapWalletError, SEPOLIA_CHAIN_ID } from '../shared/wallet';
import { useContractConfig } from '../shared/use-contract-config';
import { exitDemo } from '../shared/demo-mode';
import { useDemoMode } from '../shared/use-demo-mode';
import { ConfirmDialog, TxBanner } from './TxFlow';
import { Icon, LoadingBlock, Notice, PrimaryButton } from '../shared/warmcare';

const emptyData = { pets: [], incoming: [], disputes: [] };
const tabs = [
  ['.', 'สัตว์ของฉัน', { end: true }],
  ['register', 'ยื่นลงทะเบียน', {}],
  ['disputes', 'ข้อพิพาทของฉัน', {}],
];

export function OwnerApp() {
  // ?demo=1 ยังใช้ได้เหมือนเดิม (backward-compat ลิงก์เดิมที่ hardcode ไว้ในหน้าต่าง ๆ)
  // โดยทำงานร่วมกับ flag กลางของ demo-mode (เข้า demo จากหน้าแรกแล้วก็ใช้ demo service ได้ทันที)
  const demoFromQuery = new URLSearchParams(location.search).get('demo') === '1';
  const demoFlag = useDemoMode();
  const wantDemo = demoFlag || demoFromQuery;
  const [service, setService] = useState(() => (wantDemo ? createDemoService() : createLiveService()));
  const [session, setSession] = useState(() => (service.demo ? service.session() : null));
  const sessionRef = useRef(null);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  const [data, setData] = useState(emptyData);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [transaction, setTransaction] = useState(null);
  const navigate = useNavigate();
  // ติดตามค่า Contract Address — ผู้ใช้ตั้งใน /settings แล้วหน้านี้แสดงสถานะใหม่ทันที
  const contractConfig = useContractConfig();

  // flag กลางเปลี่ยนขณะเปิดหน้าค้าง (เข้า/ออก demo จากแถบด้านบนหรือหน้าแรก) → เปลี่ยน service
  // และเคลียร์ข้อมูลเดิมทั้งหมด กันข้อมูลจำลองปนกับของจริง
  useEffect(() => {
    if (Boolean(service.demo) === wantDemo) return;
    setService(wantDemo ? createDemoService() : createLiveService());
    setSession(null);
    setData(emptyData);
    setConfirmation(null);
    setTransaction(null);
    setError('');
  }, [service, wantDemo]);

  const resetForWalletChange = useCallback(async () => {
    if (!service.demo) {
      try {
        // chainChanged จาก switchToSepolia ของเราเองมาหลัง connect resolve ได้ —
        // เทียบค่าจริงก่อน reset เดิม ๆ ถ้า account/chain เท่าเดิมให้ข้าม
        const accounts = await window.ethereum.request({ method: 'eth_accounts' });
        const chainId = await window.ethereum.request({ method: 'eth_chainId' });
        const same = sessionRef.current
          ? accounts[0]?.toLowerCase() === sessionRef.current.account.toLowerCase() &&
            BigInt(chainId) === BigInt(SEPOLIA_CHAIN_ID)
          : false;
        if (same) return;
      } catch {
        // อ่านค่าไม่ได้ — ถือว่าเปลี่ยนจริงแล้ว reset ตามปกติ
      }
    }
    service.invalidate();
    setSession(null);
    setData(emptyData);
    setConfirmation(null);
    setTransaction(null);
    setError('Wallet หรือเครือข่ายเปลี่ยน กรุณาเชื่อมต่อใหม่');
  }, [service]);

  useEffect(() => {
    if (!service.demo) return watchWallet(resetForWalletChange);
  }, [service, resetForWalletChange]);

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setData(await service.load());
      setSession(service.session());
    } catch (e) {
      setData(emptyData);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function connect() {
    setBusy(true);
    setError('');
    try {
      await service.connect();
      setSession(service.session());
      await refresh();
    } catch (e) {
      setError(mapWalletError(e).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(action, input, title, details) {
    setConfirmation({ action, input, title, details });
    setError('');
  }

  async function execute() {
    if (busy || !confirmation) return;
    const pending = confirmation;
    setBusy(true);
    setConfirmation(null);
    setTransaction(null);
    try {
      const result = await service.act(pending.action, pending.input, (tx) => setTransaction(tx));
      setTransaction((previous) => ({ ...previous, status: 'Confirmed', demo: service.demo }));
      await refresh();
      if (pending.action === 'registerPet' && result?.petId) navigate(`/owner/pet/${result.petId}`);
    } catch (e) {
      setTransaction((previous) => ({
        ...previous,
        status: mapWalletError(e).kind === 'rejected' ? 'Rejected' : 'Failed',
        demo: service.demo,
      }));
      setError(mapWalletError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="py-8">
      {/* หัวหน้า — ผิวเดียวกับ pc-page-context / pc-page-title ของ admin */}
      <div className="pc-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <span aria-hidden="true" className="pc-mark">
              <Icon name="paw" />
            </span>
            <div className="min-w-0">
              <h1 className="!text-[27px]">ทะเบียนของฉัน</h1>
              <p className="mt-1.5 max-w-[65ch] text-[13px] text-ink">
                จัดการทะเบียนสัตว์เลี้ยงที่คุณถืออยู่บน Ethereum Sepolia
                การเปลี่ยนสถานะทุกครั้งต้องลงนามด้วย Wallet ของคุณเอง
              </p>
            </div>
          </div>
          {session ? (
            <div className="min-w-0 text-right text-xs text-muted">
              <span className="block">Wallet เชื่อมต่อแล้ว</span>
              <code className="mt-1 block text-ink">{session.account}</code>
            </div>
          ) : (
            <PrimaryButton onClick={connect} disabled={busy}>
              <Icon name="shield" className="h-4 w-4" />
              เชื่อม Wallet
            </PrimaryButton>
          )}
        </div>

        {service.demo ? (
          <p className="pc-notice mt-5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <strong className="flex items-center gap-2 font-medium text-ink">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#9c742b]" />
                โหมดสาธิต
              </strong>
              <span>ข้อมูลจำลองอยู่ใน memory ไม่ใช่ธุรกรรมจริงและไม่มีลิงก์ Etherscan</span>
            </span>
            {/* href="/owner" เดิมใช้ไม่ได้อีกแล้ว — ตอนนี้ demo เป็น flag กลาง ต้องออกผ่าน exitDemo */}
            <button type="button" className="underline" onClick={() => exitDemo()}>
              กลับไปโหมดเชื่อมจริง
            </button>
          </p>
        ) : contractConfig.source === 'none' ? (
          <Notice tone="pending" role="status" className="mt-5">
            ยังไม่ได้ตั้งค่า Contract Address — ไปที่{' '}
            <Link className="font-medium underline" to="/settings">หน้า "ตั้งค่าระบบ"</Link>{' '}
            แล้ววาง address จากการ deploy (Remix หรือหน้า Deploy) ก่อนเชื่อม Wallet
            <a className="ml-2 underline" href="/owner?demo=1">เปิดโหมดสาธิต</a>
          </Notice>
        ) : (
          <p className="pc-notice mt-5">
            <span>Ethereum Sepolia · ต้องมี deployment ของทีมก่อนเชื่อมจริง</span>
            <a className="underline" href="/owner?demo=1">เปิดโหมดสาธิต</a>
          </p>
        )}
      </div>

      <nav
        aria-label="เมนูทะเบียนของฉัน"
        className="mt-6 flex flex-wrap gap-1 rounded-[10px] p-1"
      >
        {tabs.map(([to, label, props]) => (
          <NavLink
            key={to}
            to={to}
            {...props}
            className={({ isActive }) =>
              `inline-flex min-h-9 items-center rounded-[10px] px-3 text-[13px] font-medium no-underline transition-colors ${
                isActive
                  ? 'bg-action font-semibold text-white hover:bg-action-deep'
                  : 'text-ink hover:bg-[#faf3ea]'
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>

      {error && (
        <Notice tone="negative" role="alert" className="mt-4">
          {error}
        </Notice>
      )}
      <div className="mt-4">
        <TxBanner transaction={transaction} demo={service.demo} />
      </div>

      {loading && <LoadingBlock />}

      <Outlet
        context={{
          data,
          session,
          service,
          busy,
          loading,
          submit,
          refresh,
        }}
      />

      <ConfirmDialog
        confirmation={confirmation}
        busy={busy}
        onConfirm={execute}
        onCancel={() => setConfirmation(null)}
      />
    </div>
  );
}
