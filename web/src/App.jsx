import { Suspense, lazy } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { VerifyPage } from './features/public/VerifyPage';
import { SettingsPage } from './features/shared/SettingsPage';
import { OwnerApp } from './features/owner/OwnerApp';
import { Dashboard, DisputesPage, PetDetailPage, RegisterPetPage } from './features/owner/OwnerPages';
import { Icon } from './features/shared/warmcare';
import './features/shared/warmcare.css';
// ภาพ hero ใช้ไฟล์เดียวกับที่ rattanapon ติดตั้งไว้ใน features/admin/assets
// (ไม่แก้ไขไฟล์ฝั่ง admin — ควรย้ายมาที่ shared/assets เมื่อ consolidate)
import petsBanner from './features/admin/assets/pets-banner.webp';
import { WalletConnectCard } from './features/shared/WalletConnectCard';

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
    <div className="pc-page min-h-screen">
      <a className="fixed -top-32 left-5 z-50 bg-white p-4 focus:top-3" href="#pc-content">
        ข้ามไปเนื้อหา
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-[22px] font-semibold text-ink no-underline"
          >
            <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-xl bg-[#f2e7da] text-action [&_svg]:h-5 [&_svg]:w-5">
              <Icon name="paw" />
            </span>
            PetChain
          </Link>
          <nav aria-label="เมนูหลัก" className="flex flex-wrap gap-1">
            {navItems.map(([to, label, end]) => (
              <NavLink
                key={to}
                to={to}
                end={end}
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
        </div>
      </header>
      <main id="pc-content" className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        <Outlet />
      </main>
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-5xl px-4 py-5 text-xs leading-6 sm:px-6">
          PetChain — ทะเบียนตัวตนสัตว์เลี้ยงต้นแบบบน Ethereum Sepolia
          บัตรของ PetChain ไม่ใช่เอกสารกรรมสิทธิ์ตามกฎหมาย
        </div>
      </footer>
    </div>
  );
}

const features = [
  [
    '/verify',
    'ตรวจบัตรทะเบียน',
    'สแกน QR หรือกรอกรหัส อ่านสถานะล่าสุดจาก Chain โดยไม่ต้องมี Wallet',
    'search',
  ],
  [
    '/owner',
    'ทะเบียนของฉัน',
    'ลงทะเบียน โอนทะเบียนสองฝ่าย แจ้งสัตว์หาย และยื่นข้อพิพาท',
    'chip',
  ],
  [
    '/admin',
    'ศูนย์ตรวจรับรอง',
    'สัตวแพทย์และผู้ตรวจหลักฐานรับรองทะเบียนและออกบัตร',
    'shield',
  ],
];

function Home() {
  return (
    <div className="py-8">
      <section className="pc-hero">
        <div className="pc-hero-banner">
          <div className="pc-hero-art" aria-hidden="true">
            <img src={petsBanner} width="2172" height="724" alt="" decoding="async" />
          </div>
          <div>
            <h1>ทะเบียนตัวตนสัตว์เลี้ยงบน Blockchain</h1>
            <p className="mt-2 max-w-[65ch] text-[13px] text-ink">
              PetChain แยกการระบุตัวสัตว์ การตรวจหลักฐานเจ้าของ และการรับรองทะเบียนออกจากกัน
              บันทึกผลรับรองบน Ethereum Sepolia เพื่อให้หลายฝ่ายตรวจประวัติร่วมกันได้
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                to="/verify"
                className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-transparent bg-action px-4 py-2.5 text-sm font-medium text-white no-underline hover:bg-action-deep"
              >
                <Icon name="search" className="h-4 w-4" />
                ตรวจบัตรทะเบียน
              </Link>
              <Link
                to="/owner"
                className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink no-underline hover:bg-[#faf3ea]"
              >
                <Icon name="chip" className="h-4 w-4" />
                เชื่อม Wallet และลงทะเบียน
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* เชื่อม wallet — ยืนยันทุกอย่างผ่าน extension MetaMask ไม่มี private key ในระบบ */}
      <div className="mt-6">
        <WalletConnectCard />
      </div>

      <section aria-label="ช่องทางการใช้งาน" className="mt-8">
        <h2 className="text-xl font-semibold">เริ่มใช้งานจากตรงไหนดี</h2>
        <p className="mt-2 text-sm text-muted">
          สามช่องทางหลักของระบบ ใช้ Wallet เดียวกันทั้งหมด และอ่านข้อมูลจากทะเบียนเดียวกันบน Chain
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {features.map(([to, title, description, icon]) => (
            <Link
              key={to}
              to={to}
              className="pc-card group flex flex-col p-6 no-underline transition-colors hover:bg-[#faf3ea] hover:border-control"
            >
              <span
                aria-hidden="true"
                className="grid h-10 w-10 place-items-center rounded-xl bg-[#fffaf3] text-action [&_svg]:h-5 [&_svg]:w-5"
              >
                <Icon name={icon} />
              </span>
              <span className="mt-4 flex items-center justify-between gap-3">
                <span className="text-lg font-semibold text-ink">{title}</span>
                <Icon
                  name="chevron"
                  className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
                />
              </span>
              <span className="mt-2 block text-sm leading-6 text-muted">{description}</span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="ข้อควรทราบ" className="pc-card mt-8 p-6">
        <h3 className="!mt-0">ข้อควรทราบก่อนใช้งาน</h3>
        <ul className="mt-1 space-y-2 text-sm leading-6 text-muted">
          <li className="flex gap-2">
            <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-[#356a47]" />
            บัตรดิจิทัลของ PetChain ไม่ใช่เอกสารกรรมสิทธิ์ตามกฎหมาย และไม่แทนการส่งมอบตัวสัตว์จริง
          </li>
          <li className="flex gap-2">
            <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-[#356a47]" />
            การยืนยันตัวสัตว์ต้องอ่านไมโครชิปโดยสัตวแพทย์ที่ผ่านการรับรองเท่านั้น
          </li>
          <li className="flex gap-2">
            <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-[#356a47]" />
            ทุกการเปลี่ยนสถานะต้องลงนามด้วย Wallet ของเจ้าของเอง ระบบไม่ส่งธุรกรรมแทนคุณ
          </li>
        </ul>
      </section>
    </div>
  );
}

function NotFound() {
  return (
    <div className="pc-empty pc-card my-10">
      <Icon name="search" />
      <h3>ไม่พบหน้านี้</h3>
      <p>
        กลับไป <Link className="underline" to="/">หน้าแรก</Link> หรือ{' '}
        <Link className="underline" to="/verify">หน้าตรวจบัตร</Link>
      </p>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="pc-empty my-10" role="status">
      <Icon name="refresh" />
      <h3>กำลังโหลด…</h3>
      <p>กำลังเตรียมหน้าจอสำหรับคุณ</p>
    </div>
  );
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
