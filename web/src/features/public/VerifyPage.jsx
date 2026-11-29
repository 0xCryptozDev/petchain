import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPublicService } from './public-service';
import { parseVerifyToken } from './verify-token';
import { pcId, STATUS_LABELS, STATUS_TONES } from '../shared/registry-format';
import { StatusChip } from '../shared/StatusChip';
import { Icon, Notice, PrimaryButton } from '../shared/warmcare';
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

/**
 * การ์ดผลตรวจ — ผิวเดียวกับ pc-registry-header ของ admin
 * ใช้ทั้งผลจาก Chain จริงและบัตรตัวอย่างของโหมดสาธิต (demo = true → ติดป้ายกำกับทุกจุด)
 */
function ResultCard({ result, demo = false }) {
  return (
    <section className="pc-card mt-6" aria-live="polite" aria-label={`ผลตรวจทะเบียน ${pcId(result.petId)}`}>
      {/* หัวบัตร — รูปทรงเดียวกับ pc-registry-header ของ admin */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-6 pb-4">
        <span aria-hidden="true" className="pc-mark">
          <Icon name="paw" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="!my-0 !text-[27px] !font-semibold">{pcId(result.petId)}</h2>
            <span className="text-xs text-muted">
              {demo ? 'บัตรตัวอย่าง (โหมดสาธิต — ข้อมูลจำลอง)' : 'ทะเบียนสัตว์เลี้ยงบน Sepolia'}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {result.card.version > 0 ? `บัตรดิจิทัลรุ่นที่ ${result.card.version}` : 'ยังไม่ออกบัตรดิจิทัล'}
          </p>
        </div>
        <span className="ml-auto">
          <StatusChip label={result.card.label} tone={result.card.tone} />
        </span>
      </div>
      <dl className="grid gap-x-6 gap-y-4 border-t border-line px-6 py-5 sm:grid-cols-2">
        {result.registration && (
          <div>
            <dt className="mb-1 text-xs text-muted">สถานะทะเบียน</dt>
            <dd><StatusChip label={STATUS_LABELS[result.registration] || result.registration} tone={STATUS_TONES[result.registration]} /></dd>
          </div>
        )}
        {result.lost && (
          <div>
            <dt className="mb-1 text-xs text-muted">สถานะสัตว์</dt>
            <dd><StatusChip label={STATUS_LABELS[result.lost] || result.lost} tone={STATUS_TONES[result.lost]} /></dd>
          </div>
        )}
        {result.identity && (
          <div>
            <dt className="mb-1 text-xs text-muted">การยืนยันตัวสัตว์</dt>
            <dd><StatusChip label={STATUS_LABELS[result.identity] || result.identity} tone={STATUS_TONES[result.identity]} /></dd>
          </div>
        )}
      </dl>
      <p className="border-t border-line px-6 py-4 text-xs leading-6 text-muted">
        {demo ? (
          <>
            นี่คือบัตรตัวอย่างของโหมดสาธิต ไม่ได้อ่านจาก Blockchain — การตรวจบัตรของจริงต้องมี Contract
            ที่ deploy แล้วบน Sepolia ตามที่ตั้งในหน้า "ตั้งค่าระบบ"
          </>
        ) : (
          <>
            QR ที่คัดลอกได้ไม่ใช่หลักฐานว่าตัวสัตว์ตรงกับทะเบียน เมื่อจำเป็นต้องอ่านไมโครชิปจากตัวสัตว์
            โดยสัตวแพทย์ที่ผ่านการรับรอง บัตรของ PetChain ไม่ใช่เอกสารกรรมสิทธิ์ตามกฎหมาย
          </>
        )}
      </p>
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

  // demo เปลี่ยนขณะผลตรวจค้าง → เคลียร์ทันที (pattern เดียวกับการสลับ service ใน OwnerApp)
  // กันผลตรวจจากบัตรตัวอย่างถูกแสดงเป็นผลจริงเมื่อออกจาก demo (และกลับกัน)
  useEffect(() => {
    setResult(null);
    setError('');
  }, [demo]);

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
    // query ที่ไม่มีรหัสทะเบียน (เช่น ?demo=1 จากการเข้าโหมดสาธิต) ไม่ต้อง auto-check
    // ไม่งั้นหน้ายิง error "รหัสไม่ถูกต้อง" ทันทีที่เปิด (cryptoz-review ข้อ 4)
    const params = new URLSearchParams(location.search);
    if (!['pet', 'id', 'petId'].some((key) => params.has(key))) return;
    opened.current = true;
    check(location.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl py-2">
      {/* หัวหน้า — ผิวเดียวกับหัวหน้าของ admin */}
      <div className="pc-card p-6">
        <div className="flex items-start gap-4">
          <span aria-hidden="true" className="pc-mark">
            <Icon name="search" />
          </span>
          <div className="min-w-0">
            <h1 className="!text-[27px]">ตรวจสถานะบัตรทะเบียนสัตว์</h1>
            <p className="mt-1.5 max-w-[65ch] text-[13px] text-ink">
              สแกน QR บนบัตรหรือกรอกรหัสทะเบียน ระบบอ่านสถานะล่าสุดจากทะเบียนบน Ethereum Sepolia โดยตรง
              ไม่ต้องมี Wallet และไม่แสดงข้อมูลส่วนตัวของผู้ถือทะเบียน
            </p>
          </div>
        </div>
      </div>

      {demo && (
        <Notice tone="pending" role="status" className="mt-4">
          โหมดสาธิต — แสดง "บัตรตัวอย่าง" ข้อมูลจำลอง ไม่ยิง RPC จริงและไม่แสดง address ใด ๆ
          การตรวจบัตรของจริงต้องมี Contract ที่ deploy แล้วบน Sepolia ก่อน
        </Notice>
      )}

      {!demo && !address && (
        <Notice tone="pending" role="status" className="mt-4">
          ยังไม่ได้ตั้งค่า Contract Address — ไปที่{' '}
          <Link className="font-medium underline" to="/settings">หน้า "ตั้งค่าระบบ"</Link>{' '}
          แล้ววาง address จากการ deploy (Remix IDE หรือ script deploy) ก่อนตรวจสอบ
        </Notice>
      )}

      <form
        className="pc-card mt-6 p-6"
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
          <PrimaryButton type="submit" disabled={loading}>
            {loading ? 'กำลังตรวจสอบ…' : 'ตรวจสอบ'}
          </PrimaryButton>
        </div>
        {error && !loading && (
          <Notice tone="negative" role="alert" className="mt-3">
            {error}
          </Notice>
        )}
        <p className="pc-notice mt-5">
          <span>{demo ? 'โหมดสาธิต · ตรวจกับบัตรตัวอย่างใน memory เท่านั้น' : 'อ่านสถานะโดยตรงจาก Chain · ไม่บันทึกข้อมูลของผู้ตรวจ'}</span>
        </p>
      </form>

      {loading && (
        <div className="pc-card mt-6 p-6" role="status" aria-live="polite">
          <span className="sr-only">กำลังตรวจสอบทะเบียน…</span>
          <div className="flex items-center gap-4">
            <span className="pc-skeleton h-14 w-14 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1" aria-hidden="true">
              <span className="pc-skeleton-line mb-3 block w-1/2" />
              <span className="pc-skeleton-line block w-1/3" />
            </span>
          </div>
          <span className="pc-skeleton mt-5 block h-20" aria-hidden="true" />
        </div>
      )}

      {/* โหมดสาธิต — โชว์บัตรตัวอย่างไว้ก่อน พอค้นแล้วเปลี่ยนเป็นการ์ดผลที่ค้นได้ */}
      {demo && !result && !loading && (
        <div>
          <h2 className="mt-8 text-xl font-semibold">บัตรตัวอย่าง (โหมดสาธิต)</h2>
          {DEMO_VERIFY_CARDS.map((card) => (
            <ResultCard key={card.petId} result={card} demo />
          ))}
        </div>
      )}

      {result && <ResultCard result={result} demo={demo} />}
    </div>
  );
}
