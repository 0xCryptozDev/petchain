// วัดสีจริงของ nav บนหน้าเว็บที่รันอยู่ — evidence-based color check (Coordinator)
const { chromium } = require('@playwright/test');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });

  const navInfo = await page.evaluate(() => {
    const links = [...document.querySelectorAll('header nav a')];
    return links.map((a) => {
      const cs = getComputedStyle(a);
      return {
        text: a.textContent.trim(),
        ariaCurrent: a.getAttribute('aria-current'),
        color: cs.color,
        background: cs.backgroundColor,
      };
    });
  });
  console.log(JSON.stringify(navInfo, null, 2));

  // hover ที่เมนูแรก (ไม่ active) เพื่อดูสีตอน hover
  const first = page.locator('header nav a').first();
  await first.hover();
  await page.waitForTimeout(300);
  const hovered = await first.evaluate((a) => {
    const cs = getComputedStyle(a);
    return { text: a.textContent.trim(), color: cs.color, background: cs.backgroundColor };
  });
  console.log('HOVERED:', JSON.stringify(hovered));

  await page.screenshot({ path: 'nav-colors-home.png', fullPage: false });
  console.log('saved: nav-colors-home.png');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
