/** พาเลตตโทนสถานะ — ฉบับเดียวของระบบ (StatusChip และ Notice ใน warmcare.jsx ใช้ร่วมกัน) */
export const toneClass = {
  positive: 'border-[#c6d9cc] bg-[#f2f7f3] text-[#356a47]',
  negative: 'border-[#e7cbc2] bg-[#fdf1ed] text-[#9a4e37]',
  pending: 'border-[#e9dcc0] bg-[#faf3e2] text-[#876322]',
  neutral: 'border-line bg-white text-muted',
};

/** จุดสถานะ + ข้อความ — สถานะต้องมีข้อความกำกับเสมอ (แตกฉบับเดียวกับ Warm Care) */
export function StatusChip({ label, tone = 'neutral' }) {
  const tone_ = toneClass[tone] || toneClass.neutral;
  return (
    <span className={`inline-flex min-h-8 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium ${tone_}`}>
      <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${
        tone === 'positive' ? 'bg-[#356a47]' : tone === 'negative' ? 'bg-[#9a4e37]' : tone === 'pending' ? 'bg-[#876322]' : 'bg-[#65736a]'
      }`} />
      {label}
    </span>
  );
}
