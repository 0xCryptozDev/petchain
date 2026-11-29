import { useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { pcId, STATUS_LABELS, STATUS_TONES, shortAddress, transferBlockReason, transferExpiry } from '../shared/registry-format';
import { StatusChip } from '../shared/StatusChip';
import { EmptyState, Icon, Notice, PrimaryButton, SecondaryButton } from '../shared/warmcare';

function useOwner() {
  return useOutletContext();
}

function petChips(pet) {
  return (
    <div className="flex flex-wrap gap-2">
      <StatusChip label={STATUS_LABELS[pet.registration] || pet.registration} tone={STATUS_TONES[pet.registration]} />
      <StatusChip label={`สิทธิ์ถือทะเบียน: ${STATUS_LABELS[pet.ownership] || pet.ownership}`} tone={STATUS_TONES[pet.ownership]} />
      <StatusChip label={STATUS_LABELS[pet.lost] || pet.lost} tone={STATUS_TONES[pet.lost]} />
    </div>
  );
}

function cardLine(pet) {
  if (pet.registration !== 'Active' || pet.cardVersion === 0)
    return <p className="text-sm text-muted">ยังไม่ออกบัตร — บัตรเต็มรูปแบบต้องผ่านการรับรองตัวสัตว์และเจ้าของก่อน</p>;
  return <p className="text-sm">บัตรรุ่นที่ <span className="tabular-nums">{pet.cardVersion}</span> ใช้งานได้</p>;
}

function sectionTitle({ title, count }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl font-semibold">{title}{count != null && ` (${count})`}</h2>
    </div>
  );
}

/* ---------- สัตว์ของฉัน ---------- */
export function Dashboard() {
  const { data, session, busy, submit, loading } = useOwner();
  // OwnerApp แสดง LoadingBlock ควบ Outlet อยู่แล้ว — หน้าลูกงดแสดง empty state ลวงขณะโหลด
  if (loading) return null;
  if (!session)
    return (
      <EmptyState icon="shield" title="ยังไม่เชื่อม Wallet" className="mt-6">
        เชื่อม Wallet ด้านบนเพื่อดูทะเบียนที่คุณถืออยู่ ระบบค้นจาก event บน Chain โดยตรง
      </EmptyState>
    );
  return (
    <div className="mt-6 space-y-8">
      <IncomingTransfers />
      <section aria-label="รายการสัตว์ของฉัน">
        {sectionTitle({ title: 'รายการสัตว์ของฉัน', count: data.pets.length })}
        {data.pets.length === 0 ? (
          <EmptyState icon="paw" title="ยังไม่มีทะเบียนที่ถือโดย Wallet นี้" className="mt-3"
            action={
              <Link
                to="register"
                className="mt-1 inline-flex min-h-9 items-center rounded-[10px] bg-action px-3 text-[13px] font-medium text-white no-underline hover:bg-action-deep"
              >
                ยื่นลงทะเบียนใหม่
              </Link>
            }
          >
            ยื่นลงทะเบียนใหม่ หรือรับโอนจากเจ้าของเดิม เมื่อมีทะเบียน รายการจะแสดงที่นี่
          </EmptyState>
        ) : (
          <ul className="mt-3 space-y-3">
            {data.pets.map((pet) => (
              <li key={pet.id} className="pc-card p-5 transition-colors hover:border-control hover:bg-[#fffdfa]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span aria-hidden="true" className="pc-initial">
                    <Icon name="paw" />
                  </span>
                  <Link to={`pet/${pet.id}`} className="min-w-0 flex-1 text-lg font-semibold text-action-deep underline-offset-4 hover:underline">
                    {pcId(pet.id)}
                  </Link>
                  <span className="text-xs text-muted">
                    ผู้ถือทะเบียน <code>{shortAddress(pet.holder)}</code>
                  </span>
                </div>
                <div className="mt-3">{petChips(pet)}</div>
                <div className="mt-3">{cardLine(pet)}</div>
                {pet.transfer.status === 'Pending' && (
                  <Notice tone="pending" className="mt-3">
                    มีคำขอโอนที่รอ {shortAddress(pet.transfer.recipient)} ยืนยัน · {transferExpiry(pet.transfer.expiry).label}
                    <button
                      className="ml-2 underline"
                      disabled={busy}
                      onClick={() =>
                        submit('cancelTransfer', { id: pet.id }, `ยกเลิกคำขอโอน ${pcId(pet.id)}`, [
                          'ผู้รับจะยืนยันคำขอนี้ไม่ได้อีก',
                          'คำขอถูกบันทึกเป็น Cancelled บนทะเบียน',
                        ])
                      }
                    >
                      ยกเลิกคำขอโอน
                    </button>
                  </Notice>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function IncomingTransfers() {
  const { data, busy, submit } = useOwner();
  if (data.incoming.length === 0) return null;
  return (
    <section aria-label="คำขอโอนที่รอฉันยืนยัน">
      {sectionTitle({ title: 'คำขอโอนที่รอฉันยืนยัน', count: data.incoming.length })}
      <ul className="mt-3 space-y-3">
        {data.incoming.map((pet) => (
          <li key={pet.id} className="rounded-2xl border border-[#c6d9cc] bg-[#f2f7f3] p-5">
            <p className="text-sm leading-6">
              ทะเบียน {pcId(pet.id)} จาก <code>{shortAddress(pet.holder)}</code> · {transferExpiry(pet.transfer.expiry).label}
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">
              การยืนยันจะเปลี่ยนผู้ถือทะเบียนเป็นคุณและเพิ่มรุ่นบัตร (รุ่นเดิมกลายเป็น Superseded)
              ไม่ถือเป็นการส่งมอบสัตว์จริงหรือกรรมสิทธิ์ตามกฎหมาย
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <PrimaryButton
                disabled={busy}
                onClick={() =>
                  submit('acceptTransfer', { id: pet.id }, `รับโอนทะเบียน ${pcId(pet.id)}`, [
                    'ผู้ถือทะเบียนเปลี่ยนเป็น Wallet ของคุณ',
                    'ระบบตรวจสถานะและวันหมดอายุอีกครั้งก่อนส่งธุรกรรม',
                  ])
                }
              >
                ยืนยันรับโอน
              </PrimaryButton>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- ยื่นลงทะเบียน ---------- */
export function RegisterPetPage() {
  const { submit, service } = useOwner();
  const [form, setForm] = useState({ name: '', species: '', breed: '', note: '' });
  const [formError, setFormError] = useState('');
  const set = (patch) => setForm((previous) => ({ ...previous, ...patch }));
  return (
    <form
      className="pc-card mt-6 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.name.trim() || !form.species.trim()) {
          setFormError('กรุณากรอกชื่อสัตว์และประเภท');
          return;
        }
        setFormError('');
        submit(
          'registerPet',
          { ...form },
          `ยื่นลงทะเบียน ${form.name}`,
          [
            'ระบบเตรียม digest จากข้อมูลและหลักฐานผ่าน API (ไม่เผยข้อมูลส่วนตัวบน Chain)',
            'ทะเบียนใหม่เป็นสถานะ Pending — รอสัตวแพทย์ตรวจตัวสัตว์และผู้ตรวจหลักฐานเจ้าของ',
            service.demo ? 'โหมดสาธิต: บันทึกใน memory เท่านั้น' : 'หลังลงนาม ทะเบียนจะถูกสร้างด้วยธุรกรรมของคุณ',
          ],
        );
      }}
    >
      <h2 className="!mt-0 text-xl font-semibold">ยื่นลงทะเบียนสัตว์เลี้ยงใหม่</h2>
      <p className="mt-2 max-w-[65ch] text-sm leading-6 text-muted">
        ข้อมูลโปรไฟล์เก็บฝั่งระบบ (off-chain) Chain เก็บเฉพาะ digest ที่เตรียมโดย API พร้อม nonce
        สัตว์ไม่มีชิปจะได้ทะเบียนชั่วคราวและยังไม่ออกบัตรเต็มรูปแบบ
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="ชื่อสัตว์ *" value={form.name} onChange={(name) => set({ name })} required />
        <Field label="ประเภท *" value={form.species} onChange={(species) => set({ species })} required />
        <Field label="สายพันธุ์" value={form.breed} onChange={(breed) => set({ breed })} />
        <Field label="สี/ตำหนิ" value={form.note} onChange={(note) => set({ note })} />
      </div>
      {formError && (
        <Notice tone="negative" role="alert" className="mt-4">
          {formError}
        </Notice>
      )}
      <PrimaryButton type="submit" className="mt-5">
        <Icon name="file" className="h-4 w-4" />
        ยื่นคำขอลงทะเบียน
      </PrimaryButton>
      {!service.demo && (
        <p className="mt-3 text-sm text-muted">
          ขั้นนี้ต้องเชื่อม API ของระบบ (POST /pets) เพื่อออก digest หาก API ยังไม่พร้อมจะแจ้งข้อผิดพลาดโดยไม่มีการลงนาม
        </p>
      )}
    </form>
  );
}

function Field({ label, value, onChange, required = false }) {
  const id = `field-${label.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <div>
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        className="mt-1.5 min-h-11 w-full rounded-[10px] border border-control bg-[#fffaf4] px-3 text-sm"
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/* ---------- รายละเอียดทะเบียน ---------- */
export function PetDetailPage() {
  const { data, busy, submit, service, loading } = useOwner();
  const { id } = useParams();
  const pet = [...data.pets, ...data.incoming].find((p) => p.id === id);
  // ก่อน branch ไม่พบทะเบียน — ระหว่างโหลดข้อมูลยังไม่สรุปไม่ได้ (OwnerApp แสดง skeleton ให้แล้ว)
  if (loading) return null;
  if (!pet) {
    return (
      <EmptyState icon="search" title="ไม่พบทะเบียนนี้ในรายการของคุณ" className="mt-6"
        action={
          <Link
            to="/owner"
            className="mt-1 inline-flex min-h-9 items-center rounded-[10px] border border-line bg-white px-3 text-[13px] font-medium text-ink no-underline hover:bg-[#faf3ea]"
          >
            กลับไปรายการสัตว์ของฉัน
          </Link>
        }
      >
        ทะเบียนนี้ไม่ได้ถือโดย Wallet ที่เชื่อมอยู่ หรือรหัสไม่ตรงกับรายการที่โหลดไว้
      </EmptyState>
    );
  }
  const blockedReason = transferBlockReason(pet);
  const expiry = transferExpiry(pet.transfer.expiry);
  return (
    <article className="mt-6 space-y-6">
      {/* หัวทะเบียน — รูปทรงเดียวกับ pc-registry-header ของ admin */}
      <section className="pc-card p-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span aria-hidden="true" className="pc-mark">
            <Icon name="paw" />
          </span>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="!my-0 !text-[27px] !font-semibold">{pcId(pet.id)}</h2>
            <span className="text-xs text-muted">ทะเบียนสัตว์เลี้ยงบน Sepolia</span>
          </div>
          {pet.transfer.pendingForMe && (
            <span className="ml-auto">
              <StatusChip label="รอฉันยืนยันรับโอน" tone="pending" />
            </span>
          )}
        </div>
        <div className="mt-4">{petChips(pet)}</div>
        <div className="mt-3">{cardLine(pet)}</div>
        <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-2">
          <div>
            <dt className="mb-1 text-xs text-muted">ผู้ถือทะเบียน</dt>
            <dd><code>{shortAddress(pet.holder)}</code></dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">คำขอโอนล่าสุด</dt>
            <dd className="text-sm">
              {pet.transfer.status === 'None'
                ? 'ไม่มีรายการ'
                : `${STATUS_LABELS[pet.transfer.status] || pet.transfer.status}${pet.transfer.recipient ? ` ถึง ${shortAddress(pet.transfer.recipient)}` : ''}${pet.transfer.status === 'Pending' ? ` · ${expiry.label}` : ''}`}
            </dd>
          </div>
        </dl>
      </section>

      <TransferSection pet={pet} blockedReason={blockedReason} busy={busy} submit={submit} />
      <LostFoundSection pet={pet} busy={busy} submit={submit} />
      <DisputeSection pet={pet} busy={busy} submit={submit} service={service} />
    </article>
  );
}

function TransferSection({ pet, blockedReason, busy, submit }) {
  const [recipient, setRecipient] = useState('');
  const [expiry, setExpiry] = useState('');
  const [formError, setFormError] = useState('');
  const pending = pet.transfer.status === 'Pending';
  return (
    <section className="pc-card p-6" aria-label="โอนทะเบียน">
      <h3 className="!mt-0 text-base font-semibold">โอนทะเบียนให้ผู้ใหม่</h3>
      {pending ? (
        <Notice tone="pending" className="mt-3">
          คำขอโอนรอผู้รับ {shortAddress(pet.transfer.recipient)} ยืนยัน · {transferExpiry(pet.transfer.expiry).label}
          <button
            className="ml-2 underline"
            disabled={busy}
            onClick={() =>
              submit('cancelTransfer', { id: pet.id }, `ยกเลิกคำขอโอน ${pcId(pet.id)}`, [
                'ผู้รับจะยืนยันคำขอนี้ไม่ได้อีก',
              ])
            }
          >
            ยกเลิกคำขอโอน
          </button>
        </Notice>
      ) : blockedReason ? (
        <Notice tone="negative" className="mt-3">{blockedReason}</Notice>
      ) : (
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const expiryTime = new Date(expiry).getTime();
            if (!/^0x[0-9a-fA-F]{40}$/.test(recipient.trim())) {
              setFormError('Wallet ผู้รับโอนไม่ถูกต้อง');
              return;
            }
            if (!Number.isFinite(expiryTime) || expiryTime <= Date.now()) {
              setFormError('กรุณากำหนดวันหมดอายุที่ยังไม่ผ่านมา');
              return;
            }
            setFormError('');
            submit('requestTransfer', { id: pet.id, recipient: recipient.trim(), expiry }, `สร้างคำขอโอน ${pcId(pet.id)}`, [
              `ผู้รับ: ${shortAddress(recipient.trim())}`,
              `หมดอายุ: ${new Date(expiryTime).toLocaleString('th-TH')}`,
              'ผู้รับต้องยืนยันด้วย Wallet ของตนเองจึงจะเปลี่ยนผู้ถือทะเบียน',
            ]);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium" htmlFor="recipient">Wallet ผู้รับ</label>
              <input
                id="recipient"
                type="text"
                className="mt-1.5 min-h-11 w-full rounded-[10px] border border-control bg-[#fffaf4] px-3 font-mono text-xs"
                value={recipient}
                placeholder="0x…"
                aria-invalid={Boolean(formError)}
                onChange={(e) => setRecipient(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium" htmlFor="expiry">วันหมดอายุคำขอ</label>
              <input
                id="expiry"
                type="datetime-local"
                className="mt-1.5 min-h-11 w-full rounded-[10px] border border-control bg-[#fffaf4] px-3 text-sm"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </div>
          </div>
          {formError && (
            <Notice tone="negative" role="alert">{formError}</Notice>
          )}
          <PrimaryButton type="submit" disabled={busy}>
            สร้างคำขอโอน
          </PrimaryButton>
        </form>
      )}
    </section>
  );
}

function LostFoundSection({ pet, busy, submit }) {
  return (
    <section className="pc-card p-6" aria-label="สัตว์หาย">
      <h3 className="!mt-0 text-base font-semibold">สัตว์หาย / พบสัตว์</h3>
      {pet.lost === 'Missing' ? (
        <>
          <Notice tone="negative" className="mt-3">
            ทะเบียนนี้อยู่ในสถานะสัตว์หาย — การโอนถูกระงับ ผู้พบสัตว์ติดต่อคุณผ่านระบบ
          </Notice>
          <SecondaryButton
            className="mt-3"
            disabled={busy}
            onClick={() =>
              submit('reportFound', { id: pet.id }, `ยืนยันพบสัตว์ ${pcId(pet.id)}`, [
                'ปลดสถานะ Missing — ไม่ปลดข้อพิพาทอื่นอัตโนมัติ',
              ])
            }
          >
            ยืนยันพบสัตว์แล้ว
          </SecondaryButton>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm leading-6 text-muted">
            แจ้งหายเพื่อระงับการโอนชั่วคราว คำขอโอนที่รออยู่จะถูกยกเลิกตามกฎของ Contract
          </p>
          <PrimaryButton
            className="mt-3"
            disabled={busy}
            onClick={() =>
              submit('reportMissing', { id: pet.id }, `แจ้งสัตว์หาย ${pcId(pet.id)}`, [
                'ทะเบียนเปลี่ยนเป็นสถานะ Missing และห้ามโอน',
                'คำขอโอนที่รออยู่จะถูกยกเลิก',
              ])
            }
          >
            แจ้งว่าสัตว์หาย
          </PrimaryButton>
        </>
      )}
    </section>
  );
}

function DisputeSection({ pet, busy, submit, service }) {
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  return (
    <section className="pc-card p-6" aria-label="ยื่นข้อพิพาท">
      <h3 className="!mt-0 text-base font-semibold">ยื่นข้อพิพาทสำหรับทะเบียนนี้</h3>
      <p className="mt-2 text-sm leading-6 text-muted">
        ผู้ร้องส่งหลักฐานผ่านระบบ Reviewer คัดกรองก่อนระงับทะเบียน และคณะกรรมการตัดสิน 2 ใน 3
        การยื่นข้อพิพาทไม่ freeze ทะเบียนทันที และไม่ใช่การฟ้องศาล
      </p>
      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!notes.trim()) {
            setFormError('กรุณาบันทึกเหตุผลและหลักฐานประกอบ');
            return;
          }
          setFormError('');
          submit('openDispute', { id: pet.id, notes }, `ยื่นข้อพิพาท ${pcId(pet.id)}`, [
            'API เตรียม evidence digest จากหลักฐานของคุณ (ไม่เผยเนื้อหาบน Chain)',
            'ผลการยื่นขึ้นกับธุรกรรมที่คุณลงนาม ไม่ใช่ผลตอบของ API',
          ]);
        }}
      >
        <label className="block text-sm font-medium" htmlFor="dispute-notes">เหตุผลและหลักฐานที่จะแนบ (เก็บ off-chain)</label>
        <textarea
          id="dispute-notes"
          className="mt-1.5 min-h-24 w-full rounded-[10px] border border-control bg-[#fffdfa] px-4 py-3 text-sm"
          value={notes}
          maxLength={2000}
          aria-invalid={Boolean(formError)}
          onChange={(e) => setNotes(e.target.value)}
        />
        {formError && (
          <Notice tone="negative" role="alert" className="mt-2">{formError}</Notice>
        )}
        <SecondaryButton type="submit" className="mt-3" disabled={busy}>
          ยื่นข้อพิพาท
        </SecondaryButton>
        {!service.demo && (
          <p className="mt-2 text-sm text-muted">ขั้นนี้ต้องเชื่อม API (POST /disputes) เพื่อเตรียม evidence digest</p>
        )}
      </form>
    </section>
  );
}

/* ---------- ข้อพิพาทของฉัน ---------- */
export function DisputesPage() {
  const { data, session, loading } = useOwner();
  // กัน empty state ลวงขณะโหลด — OwnerApp แสดง LoadingBlock ควบ Outlet อยู่แล้ว
  if (loading) return null;
  if (!session)
    return (
      <EmptyState icon="shield" title="ยังไม่เชื่อม Wallet" className="mt-6">
        เชื่อม Wallet ด้านบนเพื่อดูข้อพิพาทที่คุณยื่นไว้
      </EmptyState>
    );
  return (
    <section className="mt-6" aria-label="ข้อพิพาทของฉัน">
      {sectionTitle({ title: 'ข้อพิพาทของฉัน', count: data.disputes.length })}
      {data.disputes.length === 0 ? (
        <EmptyState icon="dispute" title="ยังไม่มีข้อพิพาทที่คุณยื่น" className="mt-3">
          ยื่นได้จากหน้ารายละเอียดทะเบียน เมื่อมีคำร้อง รายการจะแสดงที่นี่
        </EmptyState>
      ) : (
        <ul className="mt-3 space-y-3">
          {data.disputes.map((d) => (
            <li key={d.id} className="pc-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium">
                  คำร้องที่ {d.id} · ทะเบียน{' '}
                  <Link className="text-action-deep underline-offset-4 hover:underline" to={`/owner/pet/${d.petId}`}>
                    {pcId(d.petId)}
                  </Link>
                </span>
                <StatusChip label={STATUS_LABELS[d.status] || d.status} tone={STATUS_TONES[d.status]} />
              </div>
              {d.frozen && (
                <Notice tone="negative" className="mt-3">
                  ทะเบียนถูกระงับชั่วคราวระหว่างผู้ตรวจสอบพิจารณาคำร้อง
                </Notice>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
