import { Suspense, lazy } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { VerifyPage } from './features/public/VerifyPage';
import { SettingsPage } from './features/shared/SettingsPage';
import { OwnerApp } from './features/owner/OwnerApp';
import { Dashboard, DisputesPage, PetDetailPage, RegisterPetPage } from './features/owner/OwnerPages';
import { WalletConnectCard } from './features/shared/WalletConnectCard';
import { enterDemo, exitDemo } from './features/shared/demo-mode';
import { useDemoMode } from './features/shared/use-demo-mode';
import { FlaskIcon, PawIcon, WarningIcon } from './features/shared/icons';

// Vet/Admin workspace ของ rattanapon — mount ที่ route ของทีมตาม handoff
// (docs/vet-admin-integration.md) โดยไม่แก้ module boundary เดิม
const AdminWorkspace = lazy(() =>
  import('./features/admin/Workspace').then((m) => ({ default: m.Workspace })),
);

// Deploy UI ของ norawat (docs/deploy-ui.md) — lazy เหมือน admin เพราะ artifact.json ใหญ่
const DeployPage = lazy(() =>
  import('./features/deploy/DeployPage').then((m) => ({ default: m.DeployPage })),
);

const navItems = [
  ['/', 'หน้าแรก', true],
  ['/verify', 'ตรวจบัตร', false],
  ['/owner', 'ทะเบียนของฉัน', false],
  ['/admin', 'ศูนย์ตรวจรับรอง', false],
  ['/deploy', 'Deploy (ผู้ดูแล)', false],
  ['/settings', 'ตั้งค่าระบบ', false],
];

/**
 * แถบบอกสถานะโหมดสาธิต — วางใน AppShell ให้เห็นทุก route ที่อยู่ใน shell
 * (ยกเว้น /admin ซึ่ง mount นอก AppShell ตามโครงเดิม และมี demo handshake ของตัวเอง)
 * ป้ายต้องชัดเจนตลอดเวลาที่ข้อมูลจำลองแสดง ผู้ใช้ต้องไม่เผลอคิดว่าเป็นข้อมูลจริง
 */
function DemoBanner() {
  const demo = useDemoMode();
  if (!demo) return null;
  return (
    <div role="status" className="sticky top-0 z-40 border-b border-[#e9dcc0] bg-[#faf3e2]">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
        <p className="inline-flex items-center gap-2 text-sm text-[#876322]">
          <WarningIcon />
          <span>
            <strong className="font-semibold">โหมดสาธิต</strong> — ข้อมูลจำลอง ไม่ได้เขียนบน Blockchain
          </span>
        </p>
        <button
          type="button"
          className="inline-flex min-h-9 items-center rounded-[10px] border border-[#876322] px-3 text-sm font-medium text-[#876322] transition-colors hover:bg-[#f2e6cb]"
          onClick={exitDemo}
        >
          ออกจากโหมดสาธิต
        </button>
      </div>
    </div>
  );
}

function AppShell() {
  return (
    <div className="min-h-screen">
      <a className="fixed -top-32 left-5 z-50 bg-white p-4 focus:top-3" href="#pc-content">
        ข้ามไปเนื้อหา
      </a>
      <DemoBanner />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link to="/" className="inline-flex items-center gap-2 text-2xl font-semibold text-ink no-underline">
            <PawIcon /> PetChain
          </Link>
          <nav aria-label="เมนูหลัก" className="flex flex-wrap gap-1">
            {navItems.map(([to, label, end]) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `inline-flex min-h-9 items-center rounded-[10px] px-3 text-sm font-medium no-underline transition-colors ${
                    isActive ? 'bg-action text-white hover:bg-action-deep' : 'text-ink hover:bg-[#faf3ea]'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="pc-content" className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        <Outlet />
      </main>
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-5xl px-4 py-4 text-xs text-muted sm:px-6">
          PetChain — ทะเบียนตัวตนสัตว์เลี้ยงต้นแบบบน Ethereum Sepolia
          บัตรของ PetChain ไม่ใช่เอกสารกรรมสิทธิ์ตามกฎหมาย
        </div>
      </footer>
    </div>
  );
}

/**
 * การ์ดทางเลือกของโหมดสาธิต — คู่กับการ์ดเชื่อม wallet จริง
 * เข้า demo ได้โดยไม่ต้องมี wallet หรือ contract จริง และทุกหน้าจะมีแถบ "โหมดสาธิต" กำกับ
 */
function DemoCard() {
  const demo = useDemoMode();
  const navigate = useNavigate();
  function startDemo() {
    enterDemo();
    navigate('/owner');
  }
  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h2 className="text-lg font-semibold text-ink">ทดลองใช้โหมดสาธิต</h2>
      <p className="mt-2 text-sm text-muted">
        ลองใช้ทั้งระบบทันทีโดยไม่ต้องเชื่อม Wallet หรือมี Contract จริง — ทุกข้อมูลเป็นข้อมูลจำลอง
        ไม่ได้เขียนบน Blockchain และทุกหน้าจะมีป้าย "โหมดสาธิต" กำกับตลอด
      </p>
      <button
        type="button"
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-action bg-transparent px-5 py-2.5 text-sm font-medium text-action transition-colors hover:bg-[#faf3ea]"
        onClick={startDemo}
      >
        <FlaskIcon /> {demo ? 'กลับเข้าหน้าโหมดสาธิต' : 'ทดลองใช้โหมดสาธิต'}
      </button>
      {demo && (
        <p className="mt-2 text-xs text-muted">
          ขณะนี้โหมดสาธิตเปิดอยู่ — กดปุ่มเพื่อไปหน้าทะเบียน หรือกด "ออกจากโหมดสาธิต" ในแถบด้านบน
        </p>
      )}
    </div>
  );
}

function Home() {
  return (
    <div className="py-10">
      <h1 className="text-[32px] font-medium leading-tight">ทะเบียนตัวตนสัตว์เลี้ยงบน Blockchain</h1>
      <p className="mt-3 max-w-[65ch] text-muted">
        PetChain แยกการระบุตัวสัตว์ การตรวจหลักฐานเจ้าของ และการรับรองทะเบียนออกจากกัน
        บันทึกผลรับรองบน Ethereum Sepolia เพื่อให้หลายฝ่ายตรวจประวัติร่วมกันได้
      </p>
      {/* เชื่อม wallet — ยืนยันทุกอย่างผ่าน extension MetaMask ไม่มี private key ในระบบ */}
      {/* คู่กับโหมดสาธิต — ทางเลือกสำหรับคนที่ยังไม่มี wallet/contract */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <WalletConnectCard />
        <DemoCard />
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          ['/verify', 'ตรวจบัตรทะเบียน', 'สแกน QR หรือกรอกรหัส อ่านสถานะล่าสุดจาก Chain โดยไม่ต้องมี Wallet'],
          ['/owner', 'ทะเบียนของฉัน', 'ลงทะเบียน โอนทะเบียนสองฝ่าย แจ้งสัตว์หาย และยื่นข้อพิพาท'],
          ['/admin', 'ศูนย์ตรวจรับรอง', 'สัตวแพทย์และผู้ตรวจหลักฐานรับรองทะเบียนและออกบัตร'],
        ].map(([to, title, description]) => (
          <Link
            key={to}
            to={to}
            className="rounded-2xl border border-line bg-surface p-6 no-underline transition-colors hover:bg-[#faf3ea]"
          >
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <p className="mt-2 text-sm text-muted">{description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="py-10">
      <h1 className="text-2xl font-semibold">ไม่พบหน้านี้</h1>
      <p className="mt-2 text-muted">
        กลับไป <Link className="underline" to="/">หน้าแรก</Link> หรือ{' '}
        <Link className="underline" to="/verify">หน้าตรวจบัตร</Link>
      </p>
    </div>
  );
}

function LoadingScreen() {
  return <p className="py-10 text-sm text-muted">กำลังโหลด…</p>;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="verify" element={<VerifyPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="owner" element={<OwnerApp />}>
          <Route index element={<Dashboard />} />
          <Route path="register" element={<RegisterPetPage />} />
          <Route path="pet/:id" element={<PetDetailPage />} />
          <Route path="disputes" element={<DisputesPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
        {/* Deploy UI — lazy mount, artifact.json อยู่ใน chunk ของตัวเอง */}
        <Route
          path="deploy"
          element={
            <Suspense fallback={<LoadingScreen />}>
              <DeployPage />
            </Suspense>
          }
        />
      </Route>
      {/* Vet/Admin workspace เต็มหน้าจอ — มี chrome/sidebar ของตัวเอง */}
      <Route
        path="admin"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <AdminWorkspace />
          </Suspense>
        }
      />
      <Route path="vet" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
