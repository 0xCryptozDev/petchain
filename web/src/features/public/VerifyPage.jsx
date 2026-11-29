import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPublicService } from './public-service';
import { parseVerifyToken } from './verify-token';
import { pcId, STATUS_LABELS, STATUS_TONES } from '../shared/registry-format';
import { StatusChip } from '../shared/StatusChip';
import { useContractConfig } from '../shared/use-contract-config';
import { useDemoMode } from '../shared/use-demo-mode';

// บัตรตัวอย่างของโหมดสาธิต — รูปร่างตรงกับผล fetchStatus ของ public-service แต่เป็นข้อมูลจำลองล้วน
// ไม่มี address/wallet/tx hash จริง และไม่เคยยิง RPC ในโหมดนี้
const DEMO_VERIFY_CARDS = [
  {
    petId: '1',
    card: { status: 'Valid', label: 'บัตรใช้งานได้', tone: 'positive', version: 1 },
    registration: 'Active',
    lost: 'Normal',
    identity: 'Verified',
  },
  {
    petId: '2',
    card: { status: 'NoCard', label: 'ยังไม่ออกบัตร', tone: 'neutral', version: 0 },
  },
];

/** การ์ดผลตรวจ — ใช้ทั้งผลจาก Chain จริงและบัตรตัวอย่างของโหมดสาธิต (demo = true → ติดป้ายกำกับ) */
function ResultCard({ result, demo = false }) {
  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-6" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">
          ทะเบียน {pcId(result.petId)}
          {demo && <span className="ml-2 text-sm font-normal text-muted">(โหมดสาธิต — ข้อมูลจำลอง)</span>}
        </h2>
        <StatusChip label={result.card.label} tone={result.card.tone} />
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">รุ่นบัตร</dt>
          <dd className="tabular-nums">{result.card.version > 0 ? `รุ่นที่ ${result.card.version}` : 'ยังไม่มีบัตร'}</dd>
        </div>
        {result.registration && (
          <div>
            <dt className="text-xs text-muted">สถานะทะเบียน</dt>
            <dd><StatusChip label={STATUS_LABELS[result.registration] || result.registration} tone={STATUS_TONES[result.registration]} /></dd>
          </div>
        )}
        {result.lost && (
          <div>
            <dt className="text-xs text-muted">สถานะสัตว์</dt>
            <dd><StatusChip label={STATUS_LABELS[result.lost] || result.lost} tone={STATUS_TONES[result.lost]} /></dd>
          </div>
        )}
        {result.identity && (
          <div>
            <dt className="text-xs text-muted">การยืนยันตัวสัตว์</dt>
            <dd><StatusChip label={STATUS_LABELS[result.identity] || result.identity} tone={STATUS_TONES[result.identity]} /></dd>
          </div>
        )}
      </dl>
      {demo ? (
        <p className="mt-5 border-t border-line pt-4 text-sm text-muted">
          นี่คือบัตรตัวอย่างของโหมดสาธิต ไม่ได้อ่านจาก Blockchain — การตรวจบัตรจริงต้องมี Contract
          ที่ deploy แล้วบน Sepolia ตามที่ตั้งในหน้า "ตั้งค่าระบบ"
        </p>
      ) : (
        <p className="mt-5 border-t border-line pt-4 text-sm text-muted">
          QR ที่คัดลอกได้ไม่ใช่หลักฐานว่าตัวสัตว์ตรงกับทะเบียน เมื่อจำเป็นต้องอ่านไมโครชิปจากตัวสัตว์
          โดยสัตวแพทย์ที่ผ่านการรับรอง
        </p>
      )}
    </section>
  );
}

export function VerifyPage() {
  const { address } = useContractConfig();
  const demo = useDemoMode();
  const service = useMemo(() => {
    // โหมดสาธิต — ไม่สร้าง service ไม่ยิง RPC ใด ๆ แสดงบัตรตัวอย่างแทน
    if (demo) return null;
    try {
      return createPublicService();
    } catch (e) {
      return { error: e.message };
    }
    // address เปลี่ยน (ตั้งใน /settings หรือ tab อื่น) → สร้าง service ใหม่ให้อ่าน address ล่าสุด
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, demo]);
  const [input, setInput] = useState(() => `${location.origin}${location.pathname}${location.search}`);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function check(raw) {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const token = parseVerifyToken(raw);
      // โหมดสาธิต — ตรวจกับบัตรตัวอย่างใน memory เท่านั้น ไม่ยิง RPC และไม่แสดง address จริง
      if (demo) {
        if (!token.ok) throw new Error(token.reason);
        const sample = DEMO_VERIFY_CARDS.find((card) => card.petId === String(token.petId));
        if (!sample)
          setError(
            `โหมดสาธิตมีบัตรตัวอย่างเฉพาะ ${DEMO_VERIFY_CARDS.map((card) => pcId(card.petId)).join(' และ ')} — ไม่พบทะเบียนหมายเลข ${pcId(token.petId)}`,
          );
        else setResult(sample);
        return;
      }
      if (!token.ok) throw new Error(token.reason);
      if (!token.ok) throw new Error(token.reason);
      if (service.error) throw new Error(service.error);
      const status = await service.fetchStatus(token.petId);
      if (!status)
        setError(`ไม่พบทะเบียนหมายเลข ${pcId(token.petId)} ในระบบ กรุณาตรวจรหัสอีกครั้ง`);
      else if (status.unknown)
        setError(`ตรวจสอบทะเบียน ${pcId(token.petId)} ไม่สำเร็จ กรุณาตรวจรหัสและลองใหม่อีกครั้ง`);
      else setResult(status);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  // เปิดจาก QR มาพร้อม query — ตรวจทันทีครั้งแรก (StrictMode ยิง effect สองครั้ง ใช้ ref กัน)
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !location.search) return;
    opened.current = true;
    check(location.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="text-[32px] font-medium leading-tight">ตรวจสถานะบัตรทะเบียนสัตว์</h1>
      <p className="mt-3 max-w-[65ch] text-muted">
        สแกน QR บนบัตรหรือกรอกรหัสทะเบียน ระบบอ่านสถานะล่าสุดจากทะเบียนบน Ethereum Sepolia โดยตรง
        ไม่ต้องมี Wallet และไม่แสดงข้อมูลส่วนตัวของผู้ถือทะเบียน
      </p>

      {demo && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-[#e9dcc0] bg-[#faf3e2] px-4 py-3 text-sm text-[#876322]"
        >
          โหมดสาธิต — แสดง "บัตรตัวอย่าง" ข้อมูลจำลอง ไม่ยิง RPC จริงและไม่แสดง address ใด ๆ
          การตรวจบัตรของจริงต้องมี Contract ที่ deploy แล้วบน Sepolia ก่อน
        </p>
      )}

      {!demo && !address && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-[#e9dcc0] bg-[#faf3e2] px-4 py-3 text-sm text-[#876322]"
        >
          ยังไม่ได้ตั้งค่า Contract Address — ไปที่{' '}
          <Link className="font-medium underline" to="/settings">หน้า "ตั้งค่าระบบ"</Link>{' '}
          แล้ววาง address จากการ deploy (Remix หรือหน้า Deploy) ก่อนตรวจสอบ
        </p>
      )}

      <form
        className="mt-6 rounded-2xl border border-line bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          check(input);
        }}
      >
        <label className="block text-sm font-medium" htmlFor="verify-token">
          ลิงก์จาก QR หรือรหัสทะเบียน
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="verify-token"
            type="text"
            className="min-h-11 w-full flex-1 rounded-[10px] border border-control bg-[#fffaf4] px-3 text-sm"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="PC-0001 หรือ https://…/verify?pet=1&v=2"
            aria-invalid={Boolean(error && !loading)}
          />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-transparent bg-action px-4 py-2.5 text-sm font-medium text-white hover:bg-action-deep"
            disabled={loading}
          >
            {loading ? 'กำลังตรวจสอบ…' : 'ตรวจสอบ'}
          </button>
        </div>
        {error && !loading && (
          <p role="alert" className="mt-3 rounded-lg border border-[#e7cbc2] bg-[#fdf1ed] px-4 py-3 text-sm text-[#9a4e37]">
            {error}
          </p>
        )}
      </form>

      {/* โหมดสาธิต — โชว์บัตรตัวอย่างไว้ก่อน พอค้นแล้วเปลี่ยนเป็นการ์ดผลที่ค้นได้ */}
      {demo && !result && (
        <div>
          <h2 className="mt-8 text-lg font-semibold">บัตรตัวอย่าง (โหมดสาธิต)</h2>
          {DEMO_VERIFY_CARDS.map((card) => (
            <ResultCard key={card.petId} result={card} demo />
          ))}
        </div>
      )}

      {result && <ResultCard result={result} demo={demo} />}
    </div>
  );
}
