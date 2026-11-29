import { StatusChip } from './StatusChip';

/*
 * ชิ้นส่วน UI กลางของหน้า Home/Owner/Public — รูปทรงเดียวกับ Warm Care ของ admin
 * (Icon copy path จาก features/admin/components.jsx เฉพาะชื่อที่หน้าเหล่านี้ใช้
 * เพราะห้าม import ข้าม module จากโฟลเดอร์ admin — ดูหมายเหตุ consolidation ใน warmcare.css)
 */

const iconPaths = {
  paw: 'M9 15c-3 0-5 3-3 5 2 2 4-1 6-1s4 3 6 1c2-2 0-5-3-5M7 7c-2-3-5 0-3 3s5 0 3-3m5-3c-2-3-5 0-3 3s5 0 3-3m5 0c-2-3-5 0-3 3s5 0 3-3m5 3c-2-3-5 0-3 3s5 0 3-3',
  search: 'm21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  chevron: 'm9 5 7 7-7 7',
  chip: 'M8 8h8v8H8zM9 3v5m6-5v5M9 16v5m6-5v5M3 9h5m-5 6h5m8-6h5m-5 6h5',
  shield: 'M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7l-9-4zm-4 9 3 3 5-6',
  file: 'M14 2H5v20h14V7l-5-5zm0 0v5h5M8 12h8m-8 4h6',
  refresh: 'M20 7v5h-5M4 17v-5h5m-5 0a8 8 0 0 1 14-5m2 5a8 8 0 0 1-14 5',
  check: 'm5 12 4 4L19 6',
  queue: 'M4 5h16v15H4zM8 2v6m8-6v6M8 12h8m-8 4h5',
  review: 'M5 3h14v18H5zM8 8h8m-8 4h4m-4 4 2 2 5-5',
  dispute: 'M12 3 2 21h20L12 3zm0 6v5m0 3v1',
};

export function Icon({ name, className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className || undefined}
    >
      <path d={iconPaths[name] || iconPaths.queue} />
    </svg>
  );
}

/** ปุ่มยืนยันสำคัญ — สไตล์เดียวกับปุ่มหลักของ admin */
export function PrimaryButton({ className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-transparent bg-action px-4 py-2.5 text-sm font-medium text-white hover:bg-action-deep ${className}`}
      {...props}
    />
  );
}

/** ปุ่มรอง — ขอบขาว พื้นหลังเปลี่ยนอ่อน ๆ เหมือนปุ่มรองของ admin */
export function SecondaryButton({ className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-[#faf3ea] ${className}`}
      {...props}
    />
  );
}

/**
 * Empty state ที่ออกแบบแล้ว — ไอคอน + หัวข้อ + คำอธิบาย (และ action เพิ่มเติมได้)
 * ใช้แทนข้อความลอย ๆ ในหน้า owner/public
 */
export function EmptyState({ icon = 'paw', title, children, action, className = '' }) {
  return (
    <div className={`pc-empty pc-card ${className}`}>
      <Icon name={icon} />
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Skeleton ระหว่างโหลดข้อมูลจาก Chain — แทนข้อความ "กำลังโหลด…" ลอย ๆ */
export function LoadingBlock({ label = 'กำลังโหลดข้อมูลจาก Chain…' }) {
  return (
    <div className="pc-card mt-6 p-6" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <span className="pc-skeleton-line mb-4 block w-1/3" aria-hidden="true" />
      <span className="pc-skeleton mb-3 block h-16" aria-hidden="true" />
      <span className="pc-skeleton block h-16" aria-hidden="true" />
    </div>
  );
}

/** กล่องแจ้งเตือนสถานะ (error / pending / positive) ผิวเดียวกับ StatusChip */
const noticeTones = {
  positive: 'border-[#c6d9cc] bg-[#f2f7f3] text-[#356a47]',
  negative: 'border-[#e7cbc2] bg-[#fdf1ed] text-[#9a4e37]',
  pending: 'border-[#e9dcc0] bg-[#faf3e2] text-[#876322]',
  neutral: 'border-line bg-white text-muted',
};

export function Notice({ tone = 'neutral', className = '', children, ...props }) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-sm leading-6 ${noticeTones[tone] || noticeTones.neutral} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export { StatusChip };
