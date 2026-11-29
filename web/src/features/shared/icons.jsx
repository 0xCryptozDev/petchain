/**
 * Inline SVG icon components ร่วมของ web — มาตรฐานโปรเจกต์:
 * **ห้ามใช้ emoji ใน UI component** ให้ import icon จากไฟล์นี้เท่านั้น
 * ทุก icon วาดด้วย currentColor (ยกเว้น brand icon ที่กำหนดไว้ชัด) และ aria-hidden —
 * ความหมายของปุ่มต้องอยู่ใน label ข้อความเสมอ ไม่พึ่งรูป
 */

/** ฐานร่วมของทุก icon — ขนาดเท่าข้อความ (1em) เว้นแต่ระบุ size */
function SvgBase({ size = '1em', className, children, ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      {children}
    </svg>
  );
}

/**
 * MetaMask fox — silhouette หัวจิ้งจอก (หูสองข้าง + ปลายคาง) single-color currentColor
 * ใช้ในปุ่มเชื่อม wallet แทน emoji 🦊 (feedback ผู้ใช้: เอา icon ไม่เอา emoji)
 */
export function MetaMaskFox({ size, className }) {
  return (
    <SvgBase size={size} className={className}>
      <path
        fill="currentColor"
        d="M2.6 3.2 L9.1 5.9 L14.9 5.9 L21.4 3.2 L21 11 L17.6 16 L13.1 20.4 L12 21.9 L10.9 20.4 L6.4 16 L3 11 Z
           M12 13.2 L9.3 15.1 L12 17.8 L14.7 15.1 Z"
        fillRule="evenodd"
      />
    </SvgBase>
  );
}

/**
 * ป้ายเตือน (สามเหลี่ยม + ขีดเตือน) — ใช้แทน emoji ⚠️ ในป้าย "สำหรับผู้ดูแลระบบ"
 */
export function WarningIcon({ size, className }) {
  return (
    <SvgBase size={size} className={className}>
      <path
        d="M12 3.6 L21.6 20.2 H2.4 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 9.4 V14.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17" r="1.2" fill="currentColor" />
    </SvgBase>
  );
}

/**
 * ขวดทดลอง — ปุ่ม/ป้าย "โหมดสาธิต" แทน emoji 🧪
 */
export function FlaskIcon({ size, className }) {
  return (
    <SvgBase size={size} className={className}>
      <path
        d="M9.8 3.4 h4.4 M10.6 3.4 v5.1 L5.9 17.4 a2.2 2.2 0 0 0 2 3.2 h8.2 a2.2 2.2 0 0 0 2-3.2 L13.4 8.5 V3.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8.3 14.4 h7.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </SvgBase>
  );
}

/**
 * รอยเท้าสัตว์ (4 นิ้ว + ฝ่าเท้า) — โลโก้หัวมุมเว็บ แทน emoji 🐾
 */
export function PawIcon({ size, className }) {
  return (
    <SvgBase size={size} className={className}>
      <g fill="currentColor">
        <ellipse cx="5.6" cy="9.6" rx="1.9" ry="2.4" transform="rotate(-20 5.6 9.6)" />
        <ellipse cx="10.2" cy="6.6" rx="1.9" ry="2.4" transform="rotate(-7 10.2 6.6)" />
        <ellipse cx="14.6" cy="6.6" rx="1.9" ry="2.4" transform="rotate(7 14.6 6.6)" />
        <ellipse cx="19.2" cy="9.6" rx="1.9" ry="2.4" transform="rotate(20 19.2 9.6)" />
        <path d="M12 11.2 C15.2 11.2 17.9 13.6 17.9 16.2 C17.9 18.5 16.1 19.4 14.6 18.9 C13.7 18.6 12.5 18.4 12 18.4 C11.5 18.4 10.3 18.6 9.4 18.9 C7.9 19.4 6.1 18.5 6.1 16.2 C6.1 13.6 8.8 11.2 12 11.2 Z" />
      </g>
    </SvgBase>
  );
}
