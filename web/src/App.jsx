import { Suspense, lazy } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { VerifyPage } from './features/public/VerifyPage';
import { SettingsPage } from './features/shared/SettingsPage';
import { OwnerApp } from './features/owner/OwnerApp';
import { Dashboard, DisputesPage, PetDetailPage, RegisterPetPage } from './features/owner/OwnerPages';
import { WalletConnectCard } from './features/shared/WalletConnectCard';
import { PawIcon } from './features/shared/icons';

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

function AppShell() {
  return (
    <div className="min-h-screen">
      <a className="fixed -top-32 left-5 z-50 bg-white p-4 focus:top-3" href="#pc-content">
        ข้ามไปเนื้อหา
      </a>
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

function Home() {
  return (
    <div className="py-10">
      <h1 className="text-[32px] font-medium leading-tight">ทะเบียนตัวตนสัตว์เลี้ยงบน Blockchain</h1>
      <p className="mt-3 max-w-[65ch] text-muted">
        PetChain แยกการระบุตัวสัตว์ การตรวจหลักฐานเจ้าของ และการรับรองทะเบียนออกจากกัน
        บันทึกผลรับรองบน Ethereum Sepolia เพื่อให้หลายฝ่ายตรวจประวัติร่วมกันได้
      </p>
      {/* เชื่อม wallet — ยืนยันทุกอย่างผ่าน extension MetaMask ไม่มี private key ในระบบ */}
      <div className="mt-6">
        <WalletConnectCard />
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
