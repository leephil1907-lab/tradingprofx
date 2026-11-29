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

// ---------- landing + funded section ----------
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
ok('landing: funded section', (await page.locator('body').innerText()).includes('FUNDED TRADER PROGRAMME'));
ok('landing: nav has funded trader', (await page.locator('button:has-text("Funded Trader")').count()) > 0);

// ---------- funded trader page ----------
await page.goto(BASE + '/funded-trader', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
const ftText = await page.locator('body').innerText();
ok('funded-trader: hero', ftText.includes('Trade our capital'));
ok('funded-trader: featured plans', ftText.includes('Featured challenges'));
await page.screenshot({ path: `${OUT}/p1-funded-trader.png` });

// ---------- challenges + checkout ----------
await page.goto(BASE + '/challenges', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
const cards = await page.locator('.plan-card').count();
ok('challenges: 6 plan cards', cards >= 6, `cards=${cards}`);
await page.screenshot({ path: `${OUT}/p2-challenges.png` });
// start the 10K evaluation → should route to register with next=/challenges
await page.locator('.plan-card:has-text("10K Evaluation") button').first().click();
await page.waitForTimeout(1500);
ok('challenges: unauth → register', page.url().includes('/register') && page.url().includes('next=/challenges'), page.url());

// ---------- register → back to challenges → checkout ----------
const email = `prope2e${Date.now()}@test.local`;
await page.locator('input[placeholder="Your name"]').fill('Prop E2E');
await page.locator('input[placeholder="name@example.com"]').fill(email);
await page.locator('input[placeholder="At least 10 characters"]').fill('PropE2ePass123!');
await page.locator('.auth-submit').click();
await page.waitForTimeout(4000);
ok('register: honours ?next', page.url().includes('/challenges'), page.url());
await page.locator('.plan-card:has-text("10K Evaluation") button').first().click();
await page.waitForTimeout(1200);
ok('checkout: modal opens', (await page.locator('text=Total due today').count()) > 0);
await page.locator('button:has-text("Pay $79 (demo)")').click();
await page.waitForTimeout(2000);
const pendingText = await page.locator('body').innerText();
ok('checkout: provider reference shown', /TPFX-CH-/.test(pendingText));
await page.waitForTimeout(8000);
const paidText = await page.locator('body').innerText();
ok('checkout: account activated', paidText.includes('Account activated'));
await page.screenshot({ path: `${OUT}/p3-checkout.png` });
await page.locator('button:has-text("Open dashboard")').click();
await page.waitForTimeout(4000);

// ---------- dashboard ----------
const dashText = await page.locator('body').innerText();
ok('dashboard: prop card visible', dashText.includes('10K Evaluation') && dashText.includes('Profit target'));
ok('dashboard: risk meters', dashText.includes('Daily loss') && dashText.includes('Drawdown'));
await page.screenshot({ path: `${OUT}/p4-dashboard.png` });

// ---------- terminal for the prop account ----------
await page.locator('button:has-text("Open terminal")').first().click();
await page.waitForTimeout(5000);
ok('terminal: opens for funded account', page.url().includes('/app/terminal'), page.url());
const canvases = await page.locator('canvas').count();
ok('terminal: chart renders', canvases >= 2, `canvases=${canvases}`);
// place a small order within limits
await page.locator('input.input').nth(0).fill('0.1');
await page.locator('button:has-text("Place buy order at market")').click();
ok('terminal: order filled on funded account', await waitForText(page, /Order filled/i, 20000));
await page.screenshot({ path: `${OUT}/p5-terminal-funded.png` });

// ---------- accounts / analytics / journal / payouts ----------
await page.goto(BASE + '/dashboard/accounts', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
ok('dashboard/accounts: table', (await page.locator('table.data-table tbody tr').count()) >= 1);
await page.goto(BASE + '/dashboard/analytics', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
const anText = await page.locator('body').innerText();
ok('dashboard/analytics: stats', anText.includes('Win rate') && anText.includes('Equity curve'));
await page.screenshot({ path: `${OUT}/p6-analytics.png` });

await page.goto(BASE + '/dashboard/journal', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.locator('button:has-text("New entry")').click();
await page.waitForTimeout(700);
await page.locator('label:has-text("Title") input').fill('First funded trade');
await page.locator('textarea').fill('Bought EURUSD inside the plan limits. Stop respected, size correct.');
await page.locator('label:has-text("Tags") input').fill('discipline, eurusd');
await page.locator('button:has-text("Save entry")').click();
await page.waitForTimeout(2500);
ok('journal: entry saved', (await page.locator('body').innerText()).includes('First funded trade'));
await page.screenshot({ path: `${OUT}/p7-journal.png` });

await page.goto(BASE + '/dashboard/payouts', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
const payText = await page.locator('body').innerText();
ok('payouts: page renders', payText.includes('Request a payout') || payText.includes('No funded accounts yet'));

// ---------- rules / how it works / platform ----------
await page.goto(BASE + '/rules', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
ok('rules: plan table', (await page.locator('body').innerText()).includes('Rules by plan'));
await page.goto(BASE + '/how-it-works', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('how-it-works: journey', (await page.locator('body').innerText()).includes('From challenge to payout'));
await page.goto(BASE + '/platform', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
ok('platform: terminal overview', (await page.locator('body').innerText()).includes('The terminal your funded account trades on'));

// ---------- admin prop panel ----------
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await page.locator('input[type=email]').fill('admin@tradingprofx.local');
await page.locator('input[type=password]').fill('Admin12345!');
await page.locator('.auth-submit').click();
await page.waitForTimeout(3500);
await page.goto(BASE + '/admin/prop', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
const adminText = await page.locator('body').innerText();
ok('admin prop: overview', adminText.includes('Prop trading administration'));
ok('admin prop: purchases stat', adminText.includes('Challenge purchases'));
await page.screenshot({ path: `${OUT}/p8-admin-prop.png` });
await page.locator('.tab:has-text("Plans")').click();
await page.waitForTimeout(2500);
ok('admin prop: plans table', (await page.locator('table.data-table tbody tr').count()) >= 6);
await page.locator('.tab:has-text("Accounts")').click();
await page.waitForTimeout(2500);
ok('admin prop: accounts table', (await page.locator('table.data-table tbody tr').count()) >= 1);
await page.locator('.tab:has-text("Payouts")').click();
await page.waitForTimeout(2500);
ok('admin prop: payouts tab', /gross/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${OUT}/p9-admin-payouts.png` });

console.log(results.join('\n'));
console.log('\n--- console errors (unique) ---');
console.log([...new Set(consoleErrors)].slice(0, 12).join('\n') || 'none');
console.log('\n--- failed requests (unique) ---');
console.log([...new Set(failedRequests)].slice(0, 12).join('\n') || 'none');
await browser.close();
