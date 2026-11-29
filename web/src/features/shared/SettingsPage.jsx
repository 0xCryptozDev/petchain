/**
 * หน้า /settings — ผู้ใช้วาง Contract Address จากการ deploy เอง (ไม่เก็บในโค้ด)
 * บันทึกแล้วทุก feature ที่ต่อกับ contract-config ใช้ค่าใหม่ทันที (ผ่าน subscribe)
 * ใช้ design tokens ฉบับกลาง (tailwind.config.js) และรูปแบบฟอร์มเดียวกับ VerifyPage
 */
import { useState } from 'react';
import {
  clearContractAddress,
  getContractAddress,
  validateContractAddress,
} from './contract-config';
import { useContractConfig } from './use-contract-config';
import { etherscanAddressUrl } from './wallet';
import { StatusChip } from './StatusChip';

const SOURCE_INFO = {
  user: {
    label: 'ตั้งค่าเองในเว็บนี้',
    tone: 'positive',
    detail: 'เก็บไว้ในเบราว์เซอร์นี้ (localStorage) — ทุก feature ใช้ address นี้ทันที',
  },
  env: {
    label: 'จากไฟล์ .env (ค่าเริ่มต้น)',
    tone: 'pending',
    detail: 'มาจากค่าตอน build ถ้าต้องการใช้ deployment ของคุณเอง ให้วาง address ด้านบนแทน',
  },
  none: {
    label: 'ยังไม่ได้ตั้งค่า',
    tone: 'neutral',
    detail: 'ฟีเจอร์ที่ต้องอ่าน Chain ยังใช้งานไม่ได้ จนกว่าจะวาง address ด้านบน',
  },
};

export function SettingsPage() {
  const config = useContractConfig();
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // ตรวจรูปแบบทันทีขณะพิมพ์ — ยังไม่บันทึกจนกว่าจะกดปุ่ม
  const validation = input.trim() ? validateContractAddress(input) : null;
  const source = SOURCE_INFO[config.source] || SOURCE_INFO.none;

  function save(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    const check = validateContractAddress(input);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setContractAddress(input); // เก็บเป็น checksummed ตาม EIP-55
    setInput('');
    setNotice(`บันทึก Contract Address เป็น ${check.address} แล้ว — ทุก feature ใช้ address นี้ทันที`);
  }

  function clear() {
    setError('');
    setNotice('');
    clearContractAddress();
    const next = getContractAddress();
    setNotice(
      next.address
        ? 'ล้างค่าที่ตั้งเองแล้ว — ระบบกลับไปใช้ค่าจากไฟล์ .env (ค่าเริ่มต้น)'
        : 'ล้างค่าเรียบร้อย — ยังไม่มี Contract Address ในระบบ',
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="text-[32px] font-medium leading-tight">ตั้งค่าระบบ</h1>
      <p className="mt-3 max-w-[65ch] text-muted">
        Contract Address ได้จากการ deploy เอง (Remix IDE หรือ script deploy) ให้คัดลอกมาวางที่นี่
        ระบบจะจำค่านี้ไว้ในเบราว์เซอร์นี้และใช้กับทุก feature ทันที โดยไม่เก็บ address ไว้ในโค้ด
      </p>

      <form
        className="mt-6 rounded-2xl border border-line bg-surface p-6"
        onSubmit={save}
        aria-describedby="settings-address-help"
      >
        <label className="block text-sm font-medium" htmlFor="contract-address">
          Contract Address
        </label>
        <p id="settings-address-help" className="mt-1 text-xs text-muted">
          ตัวอย่างรูปแบบ 0x ตามด้วยตัวเลขหรือ a-f/A-F อีก 40 ตัว เช่น 0x5aaeb6053F3E94C9…
        </p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="contract-address"
            type="text"
            className="min-h-11 w-full flex-1 rounded-[10px] border border-control bg-[#fffaf4] px-3 font-mono text-sm"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError('');
              setNotice('');
            }}
            placeholder="0x…"
            spellCheck={false}
            autoComplete="off"
            aria-invalid={Boolean(validation && !validation.ok)}
            aria-describedby={validation && !validation.ok ? 'contract-address-error' : undefined}
          />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-transparent bg-action px-4 py-2.5 text-sm font-medium text-white hover:bg-action-deep disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!validation || !validation.ok}
          >
            บันทึก
          </button>
        </div>
        {validation && !validation.ok && (
          <p
            id="contract-address-error"
            role="alert"
            className="mt-3 rounded-lg border border-[#e7cbc2] bg-[#fdf1ed] px-4 py-3 text-sm text-[#9a4e37]"
          >
            {validation.message}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-3 rounded-lg border border-[#c6d9cc] bg-[#f2f7f3] px-4 py-3 text-sm text-[#356a47]">
            {notice}
          </p>
        )}
      </form>

      <section
        className="mt-6 rounded-2xl border border-line bg-surface p-6"
        aria-label="ค่า Contract Address ปัจจุบัน"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">ค่าที่ใช้อยู่ตอนนี้</h2>
          <StatusChip label={source.label} tone={source.tone} />
        </div>
        <p className="mt-2 text-sm text-muted">{source.detail}</p>
        {config.address ? (
          <div className="mt-4">
            <code className="block break-all rounded-lg border border-line bg-[#fffaf4] px-3 py-2 font-mono text-sm">
              {config.address}
            </code>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <a
                className="text-sm underline"
                href={etherscanAddressUrl(config.address)}
                target="_blank"
                rel="noreferrer"
              >
                ดูบน Etherscan
              </a>
              {config.source === 'user' && (
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center rounded-[10px] border border-control px-3 text-sm font-medium text-ink hover:bg-[#faf3ea]"
                  onClick={clear}
                >
                  ล้างค่าที่ตั้งเอง
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-[#e9dcc0] bg-[#faf3e2] px-4 py-3 text-sm text-[#876322]">
            ยังไม่มี address ในระบบ — หน้าตรวจบัตรและทะเบียนของฉันจะแสดงข้อความแนะนำไปหน้านี้แทนการอ่าน Chain
          </p>
        )}
      </section>
    </div>
  );
}
