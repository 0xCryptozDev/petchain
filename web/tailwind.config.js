/** @type {import('tailwindcss').Config} */
// Warm Care tokens ฉบับกลางของ web — ค่าตรงกับ DESIGN.md frontmatter และ
// features/admin/tailwind.config.js (admin ยืม config นี้ผ่าน sharedConfig)
// Owner/Public ของ norawat ใช้ฉบับนี้เพื่อไม่ให้ design system แตกฉบับ
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        action: '#c64f29',
        'action-deep': '#92371d',
        'accent-soft': '#f5e8d9',
        'ready-line': '#c6d9cc',
        ink: '#392e28',
        muted: '#756354',
        canvas: '#fff7ed',
        surface: '#ffffff',
        line: '#eadfd2',
        control: '#a38b76',
        'queue-selected': '#eadbca',
        'nav-active': '#f1e4d4',
        'nav-hover': '#faf3ea',
        'field-search': '#fffaf4',
        'field-note': '#fffdfa',
        positive: '#356a47',
        pending: '#876322',
        negative: '#9a4e37',
        'status-neutral': '#65736a',
        error: '#b94944',
      },
      fontFamily: { sans: ['Noto Sans Thai', 'Tahoma', 'sans-serif'] },
      screens: { wide: '1181px' },
    },
  },
  plugins: [],
};
