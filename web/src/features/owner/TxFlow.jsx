import { useEffect, useRef } from 'react';
import { etherscanTxUrl, isFinalTxStatus, TX_STATUS_LABELS } from '../shared/wallet';

/** แถบสถานะธุรกรรม — แสดงเฉพาะ hash ที่ wallet คืนจริง (demo ไม่มี hash) */
export function TxBanner({ transaction, demo }) {
  if (!transaction) return null;
  const label = TX_STATUS_LABELS[transaction.status] || transaction.status;
  const final = isFinalTxStatus(transaction.status);
  const positive = transaction.status === 'Confirmed';
  const negative = transaction.status === 'Failed' || transaction.status === 'Rejected';
  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
        positive
          ? 'border-[#c6d9cc] bg-[#f2f7f3] text-[#356a47]'
          : negative
            ? 'border-[#e7cbc2] bg-[#fdf1ed] text-[#9a4e37]'
            : 'border-line bg-surface text-muted'
      }`}
    >
      <span className="font-medium">{label}{demo ? ' (โหมดสาธิต)' : ''}</span>
      {transaction.hash && !demo && (
        <a href={etherscanTxUrl(transaction.hash)} target="_blank" rel="noreferrer" className="underline">
          เปิดบน Etherscan
        </a>
      )}
    </div>
  );
}

/**
 * กล่องยืนยันก่อนลงนาม — แสดงเป้าหมายและผลที่คาดว่าจะเกิดก่อนเปิด Wallet
 * เกณฑ์ 2 confirmations แสดงในสถานะธุรกรรม (ไม่ใช่ finality)
 */
export function ConfirmDialog({ confirmation, busy, onConfirm, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    if (confirmation) ref.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmation, busy, onCancel]);
  if (!confirmation) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={confirmation.title}
        className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6"
      >
        <h2 className="text-xl font-semibold">{confirmation.title}</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {confirmation.details.map((line) => (
            <li key={line} className="flex gap-2">
              <span aria-hidden="true" className="text-action">•</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted">
          ระบบจะเปิด Wallet ให้คุณลงนาม การยืนยันสำเร็จต้องรอ 2 confirmations
          การกดปุ่มนี้ยังไม่ส่งธุรกรรมจนกว่าคุณจะลงนามใน Wallet
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium hover:bg-[#faf3ea]"
            onClick={onCancel}
            disabled={busy}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            ref={ref}
            className="inline-flex min-h-11 items-center rounded-[10px] border border-transparent bg-action px-4 py-2.5 text-sm font-medium text-white hover:bg-action-deep"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'กำลังดำเนินการ…' : 'ลงนามใน Wallet'}
          </button>
        </div>
      </div>
    </div>
  );
}
