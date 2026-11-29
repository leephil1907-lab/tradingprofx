import { chromium } from 'playwright';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:8080';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
for (const path of ['/', '/markets', '/tools']) {
  const t0 = Date.now();
  await page.goto(BASE + path, { waitUntil: 'load' });
  const load = Date.now() - t0;
  const perf = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const res = performance.getEntriesByType('resource');
    return {
      ttfb: Math.round(nav.responseStart),
      dom: Math.round(nav.domContentLoadedEventEnd),
      transferKB: Math.round(res.reduce((s, r) => s + (r.transferSize || 0), 0) / 1024),
      requests: res.length,
    };
  });
  console.log(`${path.padEnd(10)} load=${load}ms  ttfb=${perf.ttfb}ms  dcl=${perf.dom}ms  transfer=${perf.transferKB}KB  requests=${perf.requests}`);
}
await browser.close();
