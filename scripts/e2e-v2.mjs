import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:8080';
const OUT = process.env.E2E_SHOTS_DIR || '/home/user/workspace/.tools/shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
const failedRequests = [];
function ok(name, cond, extra = '') {
  results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + String(e.message).slice(0, 200)));
page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) failedRequests.push(`${r.status()} ${r.url().replace(BASE, '')}`); });

async function overflow(viewport, path, name) {
  await page.setViewportSize(viewport);
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok(`no horizontal overflow · ${name} @${viewport.width}`, m.sw <= m.cw + 2, `scrollW=${m.sw} clientW=${m.cw}`);
}

// ---------- public pages ----------
await page.setViewportSize({ width: 1440, height: 900 });
for (const [path, name, marker] of [
  ['/', 'home', 'live, honestly-labelled data'],
  ['/markets', 'markets', 'Live market watch'],
  ['/tools', 'tools', 'Trader toolkit'],
  ['/status', 'status', 'Platform health'],
  ['/accounts', 'accounts', 'Choose your account'],
  ['/platforms', 'platforms', 'Everything you need'],
  ['/education', 'education', 'Learning centre'],
  ['/about', 'about', 'verified TradingPRO-inspired'],
  ['/legal', 'legal', 'Terms, risk disclosure'],
  ['/contact', 'contact', 'Talk to support'],
]) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2400);
  const text = await page.locator('body').innerText();
  ok(`page renders · ${name}`, text.includes(marker), path);
}

// ---------- 404 scene ----------
await page.goto(BASE + '/this-route-does-not-exist', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
const nf = await page.locator('body').innerText();
ok('404 scene renders', nf.includes('slipped outside the spread') && nf.includes('404'));
await page.screenshot({ path: `${OUT}/v2-404.png` });

// ---------- global chrome ----------
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2600);
ok('ticker present', (await page.locator('.tick').count()) >= 10, `ticks=${await page.locator('.tick').count()}`);
ok('hero orb canvas', (await page.locator('.orb-canvas').count()) === 1);
const heroText = await page.locator('body').innerText();
ok('hero copy present', heroText.includes('live, honestly-labelled data'));
await page.screenshot({ path: `${OUT}/v2-home.png` });

// mega menu hover
await page.locator('.g-link', { hasText: 'Markets' }).first().hover();
await page.waitForTimeout(700);
ok('mega menu opens', (await page.locator('.g-mega').count()) === 1);
const megaText = await page.locator('.g-mega').innerText();
ok('mega menu has columns + feature', /asset classes/i.test(megaText) && /featured/i.test(megaText));
await page.screenshot({ path: `${OUT}/v2-megamenu.png` });
await page.mouse.move(720, 500);
await page.waitForTimeout(500);

// carousel
const car = page.locator('.carousel');
ok('carousel present', (await car.count()) === 1);
const dots = await page.locator('.car-dot').count();
ok('carousel dots', dots === 4, `dots=${dots}`);
const before = await page.locator('.mock-bar span').first().innerText();
await page.locator('.car-arrow.right').click();
await page.waitForTimeout(900);
const after = await page.locator('.mock-bar span').first().innerText();
ok('carousel advances', before !== after, `${before} → ${after}`);
await page.screenshot({ path: `${OUT}/v2-carousel.png` });

// mobile drawer
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2200);
await page.locator('.g-burger').click();
await page.waitForTimeout(700);
ok('mobile drawer opens', (await page.locator('.g-drawer-panel').count()) === 1);
await page.screenshot({ path: `${OUT}/v2-mobile-drawer.png` });
await page.locator('.g-drawer-scrim').click({ force: true });
await page.waitForTimeout(500);

// overflow sweep
for (const vp of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
  await overflow(vp, '/', 'home');
  await overflow(vp, '/markets', 'markets');
}
await page.setViewportSize({ width: 1440, height: 900 });

// ---------- one-click sample client ----------
await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await page.locator('button:has-text("Open sample client")').click();
await page.waitForTimeout(4500);
ok('sample client one-click login', page.url().includes('/app'), page.url());
const ov = await page.locator('body').innerText();
ok('overview shows sample balance', ov.includes('10,000') || ov.includes('9,'), '');
await page.screenshot({ path: `${OUT}/v2-portal-overview.png` });

// positions seeded
await page.goto(BASE + '/app/terminal', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const termText = await page.locator('body').innerText();
ok('terminal loads with seeded positions', /BTCUSD|XAUUSD/.test(termText));
ok('terminal chart canvases', (await page.locator('canvas').count()) >= 2);
await page.screenshot({ path: `${OUT}/v2-terminal.png` });

// place + close a fresh market order via UI
await page.locator('input.input').first().fill('0.01');
await page.locator('button:has-text("Place buy order at market")').click();
await page.waitForTimeout(3000);
ok('UI order filled', /Order filled/i.test(await page.locator('body').innerText()));
const closeBtn = page.locator('tbody button:has-text("Close")').first();
if (await closeBtn.count()) {
  await closeBtn.click();
  await page.waitForTimeout(2500);
  ok('UI position closed', /Position closed/i.test(await page.locator('body').innerText()));
}

// ---------- funding (live account, deposit checkout) ----------
await page.goto(BASE + '/app/funding', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
const fundText = await page.locator('body').innerText();
ok('funding page shows live account', /Live account/i.test(fundText));
const selectLive = page.locator('button:has-text("Select")').first();
if (await selectLive.count()) {
  await selectLive.click();
  await page.waitForTimeout(3500);
  await page.goto(BASE + '/app/funding', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
}
await page.locator('button:has-text("Start deposit checkout")').click();
await page.waitForTimeout(9000);
ok('deposit checkout confirmed', /approved/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${OUT}/v2-funding.png` });

// ---------- backtests ----------
await page.goto(BASE + '/app/backtests', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('backtest history seeded', /EURUSD/i.test(await page.locator('body').innerText()));
await page.locator('button:has-text("Run backtest")').click();
await page.waitForTimeout(12000);
ok('backtest run completes', /Net return|Max drawdown/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${OUT}/v2-backtest.png` });

// ---------- admin: emails + core pages ----------
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1800);
await page.locator('button:has-text("Open admin panel")').click();
await page.waitForTimeout(4500);
ok('admin one-click login', page.url().includes('/admin'), page.url());
for (const [path, name, marker] of [
  ['/admin', 'overview', 'Platform overview'],
  ['/admin/users', 'users', 'Users'],
  ['/admin/funding', 'funding', 'Funding review'],
  ['/admin/kyc', 'kyc', 'KYC review queue'],
  ['/admin/emails', 'emails', 'Email outbox'],
  ['/admin/audit', 'audit', 'Audit log'],
  ['/admin/instruments', 'instruments', 'Instruments'],
]) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2600);
  ok(`admin page · ${name}`, (await page.locator('body').innerText()).includes(marker));
}
await page.screenshot({ path: `${OUT}/v2-admin-emails.png` });

console.log(results.join('\n'));
console.log('\n--- console errors (unique) ---');
console.log([...new Set(consoleErrors)].slice(0, 12).join('\n') || 'none');
console.log('\n--- failed requests (unique) ---');
console.log([...new Set(failedRequests)].slice(0, 12).join('\n') || 'none');
await browser.close();
