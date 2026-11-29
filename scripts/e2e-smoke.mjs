import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:8080';
const OUT = process.env.E2E_SHOTS_DIR || './e2e-shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
const failedRequests = [];
function ok(name, cond, extra = '') {
  results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
}

async function waitForText(page, pattern, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const text = await page.locator('body').innerText();
    if (pattern.test(text)) return true;
    await page.waitForTimeout(400);
  }
  return false;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 220)); });
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + String(e.message).slice(0, 220)));
page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().replace(BASE, '')}`); });

// ---------- landing ----------
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
ok('landing: hero heading', (await page.locator('h1').first().innerText()).includes('Built around traders'));
const quoteRows = await page.locator('.quote-row').count();
ok('landing: live quotes panel', quoteRows >= 5, `rows=${quoteRows}`);
ok('landing: ticker present', (await page.locator('.ticker-track').count()) > 0);
await page.screenshot({ path: `${OUT}/t1-landing.png` });

// ---------- markets ----------
await page.goto(BASE + '/markets', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4500);
const marketRows = await page.locator('.data-table tbody tr').count();
ok('markets: instrument table', marketRows >= 15, `rows=${marketRows}`);
const canvases = await page.locator('canvas').count();
ok('markets: chart rendered', canvases >= 1, `canvases=${canvases}`);
await page.screenshot({ path: `${OUT}/t2-markets.png` });

// ---------- register ----------
const email = `e2e${Date.now()}@test.local`;
await page.goto(BASE + '/register', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await page.locator('input[placeholder="Your name"]').fill('E2E Trader');
await page.locator('input[placeholder="name@example.com"]').fill(email);
await page.locator('input[placeholder="At least 10 characters"]').fill('E2ePassword123!');
await page.locator('.auth-submit').click();
await page.waitForTimeout(4500);
ok('register: reached portal', page.url().includes('/app'), page.url());
const overviewText = await page.locator('body').innerText();
ok('overview: demo balance 10,000', overviewText.includes('10,000'), '');
await page.screenshot({ path: `${OUT}/t3-overview.png` });

// ---------- terminal: market order ----------
await page.goto(BASE + '/app/terminal?symbol=BTCUSD', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);
const termText = await page.locator('body').innerText();
ok('terminal: watchlist', termText.includes('Market watch'));
ok('terminal: chart canvases', (await page.locator('canvas').count()) >= 2, `canvases=${await page.locator('canvas').count()}`);
await page.locator('input.input').nth(0).fill('0.01'); // quantity (order ticket first input)
const buyBtn = page.locator('button:has-text("Place buy order at market")');
await buyBtn.click();
await page.waitForTimeout(3000);
const afterOrder = await page.locator('body').innerText();
ok('terminal: order filled toast', /Order filled/i.test(afterOrder));
ok('terminal: position in table', afterOrder.includes('BTCUSD'));
await page.screenshot({ path: `${OUT}/t4-terminal.png` });

// close position
const closeBtn = page.locator('table button:has-text("Close")').first();
let found = false;
for (let i = 0; i < 40; i++) {
  if (await closeBtn.count()) { found = true; break; }
  await page.waitForTimeout(500);
}
if (found) {
  await closeBtn.click();
  ok('terminal: position closed', await waitForText(page, /Position closed/i, 25000));
} else {
  ok('terminal: position closed', false, 'close button not found');
}

// ---------- pending order ----------
await page.locator('select.input').first().selectOption('limit');
await page.waitForTimeout(600);
const limitInput = page.locator('input[placeholder]').filter({ hasNot: page.locator('') });
const bidNow = await page.locator('body').innerText();
const m = bidNow.match(/Bid\s+([\d,]+\.\d+)/);
const limitPrice = m ? (parseFloat(m[1].replace(/,/g, '')) * 0.9).toFixed(2) : '50000';
await page.locator('label:has-text("Limit price") input').fill(limitPrice);
await page.locator('button:has-text("Place limit buy order")').click();
await page.waitForTimeout(2500);
ok('terminal: pending order placed', /Pending order placed/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${OUT}/t5-pending.png` });

// ---------- orders page ----------
await page.goto(BASE + '/app/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const ordersText = await page.locator('body').innerText();
ok('orders: pending order listed', ordersText.includes('pending'));
const cancelBtn = page.locator('tbody button:has-text("Cancel"):not(:has-text("Cancelled"))').first();
if (await cancelBtn.count()) {
  await cancelBtn.click();
  ok('orders: cancel works', await waitForText(page, /Order cancelled/i, 25000));
} else {
  ok('orders: cancel works', false, 'cancel button not found');
}
await page.screenshot({ path: `${OUT}/t6-orders.png` });

// ---------- backtest ----------
await page.goto(BASE + '/app/backtests', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.locator('button:has-text("Run backtest")').click();
await page.waitForTimeout(9000);
const btText = await page.locator('body').innerText();
ok('backtest: completed with metrics', /Net return|Max drawdown/i.test(btText));
await page.screenshot({ path: `${OUT}/t7-backtest.png` });

// ---------- funding ----------
await page.goto(BASE + '/app/funding', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.locator('button:has-text("Live")').first().click(); // create live account
await page.waitForTimeout(2500);
// select the live account (last card's Select button)
const selectButtons = page.locator('button:has-text("Select")');
if (await selectButtons.count()) {
  await selectButtons.first().click();
  await page.waitForTimeout(3500);
}
await page.goto(BASE + '/app/funding', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const depositBtn = page.locator('button:has-text("Start deposit checkout")');
await depositBtn.click();
await page.waitForTimeout(9000);
const fundText = await page.locator('body').innerText();
ok('funding: checkout confirmed', /approved/i.test(fundText), '');
await page.screenshot({ path: `${OUT}/t8-funding.png` });

// ---------- KYC ----------
await page.goto(BASE + '/app/kyc', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await page.locator('input.input').first().fill('E2E Trader Legal');
const png1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
await page.locator('input[type=file]').setInputFiles({ name: 'passport.png', mimeType: 'image/png', buffer: Buffer.from(png1x1, 'base64') });
await page.waitForTimeout(600);
await page.locator('button:has-text("Submit for review")').click();
await page.waitForTimeout(2500);
ok('kyc: submission accepted', /pending|review/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${OUT}/t9-kyc.png` });

// ---------- support ----------
await page.goto(BASE + '/app/support', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await page.locator('button:has-text("New ticket")').click();
await page.waitForTimeout(600);
await page.locator('label:has-text("Subject") input').fill('E2E test ticket');
await page.locator('textarea').fill('Automated end-to-end verification of the support workflow.');
await page.locator('button:has-text("Submit ticket")').click();
await page.waitForTimeout(2500);
ok('support: ticket created', (await page.locator('body').innerText()).includes('E2E test ticket'));
await page.locator('input[placeholder="Type your reply…"]').fill('Follow-up message.');
await page.locator('button:has-text("Send")').click();
await page.waitForTimeout(1500);
ok('support: reply posted', (await page.locator('body').innerText()).includes('Follow-up message'));
await page.screenshot({ path: `${OUT}/t10-support.png` });

// ---------- settings / referral ----------
await page.goto(BASE + '/app/settings', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const settingsText = await page.locator('body').innerText();
ok('settings: referral code present', /Your code/i.test(settingsText));

// ---------- mobile ----------
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${OUT}/t11-mobile.png` });
ok('mobile: landing renders', (await page.locator('h1').first().innerText()).length > 5);

// ---------- admin ----------
await page.setViewportSize({ width: 1440, height: 900 });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await page.locator('input[type=email]').fill('admin@tradingprofx.local');
await page.locator('input[type=password]').fill('Admin12345!');
await page.locator('.auth-submit').click();
await page.waitForTimeout(3500);
await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
const adminText = await page.locator('body').innerText();
ok('admin: overview loads', /Platform overview/i.test(adminText));
ok('admin: stats render', /Trading accounts/i.test(adminText));
await page.screenshot({ path: `${OUT}/t12-admin.png` });
await page.goto(BASE + '/admin/users', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('admin: users list', (await page.locator('.data-table tbody tr').count()) >= 2);
await page.goto(BASE + '/admin/funding', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/t13-admin-funding.png` });
ok('admin: funding queue', /Funding review/i.test(await page.locator('body').innerText()));
await page.goto(BASE + '/admin/kyc', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('admin: kyc queue', /KYC review queue/i.test(await page.locator('body').innerText()));
await page.goto(BASE + '/admin/audit', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('admin: audit log', (await page.locator('.data-table tbody tr').count()) >= 5);
await page.goto(BASE + '/admin/instruments', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('admin: instruments', (await page.locator('.data-table tbody tr').count()) >= 15);
await page.screenshot({ path: `${OUT}/t14-admin-instruments.png` });

console.log(results.join('\n'));
console.log('\n--- console errors (unique) ---');
console.log([...new Set(consoleErrors)].slice(0, 12).join('\n') || 'none');
console.log('\n--- failed requests (unique) ---');
console.log([...new Set(failedRequests)].slice(0, 12).join('\n') || 'none');
await browser.close();
