// End-to-end test of the built app: npm run test:ui (needs a display; use xvfb-run on Linux).
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

const profile = await mkdtemp(join(tmpdir(), 'wt-ui-'));
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const errors = [];
const pages = ['dashboard', 'snow', 'appearance', ...(process.platform === 'win32' ? ['tweaks'] : []), 'settings'];

async function launch() {
  const extra = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`, ...extra] });
  const page = await app.firstWindow();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.locator('html.ready').waitFor();
  return { app, page };
}
const step = (name) => console.log(`ok - ${name}`);
const shot = (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
const world = (page, code) => page.evaluate(`(() => { const w = window.snowEngine.snapshot; return ${code}; })()`);

let { app, page } = await launch();
step('window starts');

assert.equal(await page.evaluate(() => typeof window.require + typeof window.process), 'undefinedundefined');
step('renderer has no Node access');

for (const name of pages) {
  await page.click(`.nav-item[data-page="${name}"]`);
  assert.equal(await page.locator('.page.active').getAttribute('id'), `page-${name}`);
  await page.waitForTimeout(1200);
  const overflow = await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; });
  assert.ok(overflow <= 0, `${name} overflows horizontally by ${overflow}`);
  await shot(page, name);
}
step('navigation, no horizontal overflow');

await page.click('.nav-item[data-page="snow"]');
const setRange = (path, v) => page.locator(`input[type=range][data-bind="${path}"]`).first().evaluate((el, value) => {
  el.value = String(value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, v);
const values = { count: 420, speed: 150, wind: -40, size: 140, gravity: 180, repulsion: 160, collision: 80, accumulation: 90 };
for (const [key, v] of Object.entries(values)) {
  await setRange(`snow.${key}`, v);
  assert.ok((await page.locator(`output[data-for="snow.${key}"]`).textContent()).includes(String(Math.abs(v))));
}
assert.equal(await world(page, 'w.flakes.filter(f => !f.extra).length'), 420);
assert.equal(await world(page, 'w.params.gravity'), 180);
assert.ok(await world(page, 'w.flakes.every(f => Math.abs(f.r - f.base * 1.4) < 1e-6)'));
step('every slider changes the live simulation');

await setRange('snow.wind', 0);
await setRange('snow.speed', 100);
await setRange('snow.gravity', 100);
await page.waitForTimeout(1000);
const cursorTest = async () => {
  await page.mouse.move(700, 420);
  for (let i = 0; i < 40; i += 1) {
    await page.mouse.move(700 + (i % 2), 420);
    await page.waitForTimeout(25);
  }
  return world(page, 'w.flakes.filter(f => Math.hypot(f.x - 700, f.y - 420) < 22).length');
};
assert.equal(await cursorTest(), 0);
await shot(page, 'cursor');
step('real mouse input clears flakes around the cursor');

await page.mouse.move(2, 2);
await page.waitForTimeout(25000);
const depth = () => world(page, 'w.pile.reduce((a, b) => a + b, 0) / w.pile.length');
const before = await depth();
assert.ok(before > 5, `pile depth ${before}`);
await shot(page, 'pile');
step(`snow accumulates (${before.toFixed(1)} px after about 25 s)`);

const size = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
await page.mouse.move(100, size.h - 6);
await page.mouse.move(size.w - 100, size.h - 6, { steps: 25 });
await page.waitForTimeout(150);
assert.ok(await world(page, 'w.flakes.filter(f => f.extra).length') > 0);
await shot(page, 'sweep');
step('sweeping the pile kicks snow up');

await page.mouse.move(200, size.h - 12);
for (let x = 200; x < 560; x += 6) {
  await page.mouse.move(x, size.h - 12);
  await page.waitForTimeout(20);
}
assert.ok(await world(page, 'w.balls.length') > 0, 'no snowball');
await shot(page, 'snowball');
step('a slow push with the real mouse rolls a snowball');

await page.click('#snow-toggle');
assert.equal(await page.evaluate(() => window.snowEngine.running), false);
assert.equal(await world(page, 'w.balls.length + Math.max(...w.pile)'), 0);
assert.equal(await page.locator('#snow-toggle-label').textContent(), 'Snow off');
await page.click('#snow-toggle');
assert.equal(await page.evaluate(() => window.snowEngine.running), true);
step('title bar switch turns snow off and on');

await page.click('#page-snow label.switch:has([data-bind="snow.enabled"])');
assert.equal(await page.evaluate(() => window.snowEngine.running), false);
await page.click('#page-snow label.switch:has([data-bind="snow.enabled"])');
assert.equal(await page.evaluate(() => window.snowEngine.running), true);
step('snow on/off stops and restarts the loop');

await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
await page.waitForTimeout(400);
assert.equal(await page.evaluate(() => window.snowEngine.running), false);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
await page.waitForTimeout(400);
assert.equal(await page.evaluate(() => window.snowEngine.running), true);
step('animation pauses while the window is hidden');

for (const q of ['low', 'high']) {
  await page.click(`#page-snow [data-set="snow.quality"][data-value="${q}"]`);
  await page.waitForTimeout(2500);
  console.log(`     ${q}: ${await page.locator('#live-fps').textContent()}`);
}
step('quality levels apply');

await page.click('.nav-item[data-page="appearance"]');
await page.click('[data-set="appearance.theme"][data-value="light"]');
await page.click('[data-set="appearance.accent"][data-value="#86e3c3"]');
await setRange('appearance.blur', 8);
await setRange('appearance.transparency', 50);
const style = await page.evaluate(() => { const r = document.documentElement; return [r.dataset.theme, r.style.getPropertyValue('--accent'), r.style.getPropertyValue('--blur'), r.style.getPropertyValue('--panel-alpha')]; });
assert.deepEqual(style, ['light', '#86e3c3', '8px', '0.5']);
await page.waitForTimeout(800);
await shot(page, 'light');
await page.click('label.switch:has([data-bind="appearance.glass"])');
assert.ok(await page.locator('#blur-range').isDisabled());
await page.click('label.switch:has([data-bind="appearance.animations"]) >> nth=0');
assert.ok(await page.evaluate(() => document.documentElement.classList.contains('no-animations')));
step('appearance settings apply live');

await page.click('.nav-item[data-page="settings"]');
await page.selectOption('[data-bind="app.startPage"]', 'appearance');
await page.waitForTimeout(600);
await app.close();
const stored = JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8'));
assert.equal(stored.snow.count, 420);
assert.equal(stored.appearance.theme, 'light');
({ app, page } = await launch());
assert.equal(await page.locator('.page.active').getAttribute('id'), 'page-appearance');
assert.equal(await page.locator('[data-bind="snow.count"]').inputValue(), '420');
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
step('settings survive a restart');

await page.click('.nav-item[data-page="snow"]');
await page.click('[data-reset="snow"]');
await page.waitForTimeout(300);
assert.equal(await page.locator('[data-bind="snow.count"]').inputValue(), '180');
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
page.on('dialog', (dialog) => dialog.accept());
await page.click('.nav-item[data-page="settings"]');
await page.click('[data-reset="all"]');
await page.waitForTimeout(400);
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
step('snow reset and full reset');

await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 620));
for (const name of pages) {
  await page.click(`.nav-item[data-page="${name}"]`);
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; });
  assert.ok(overflow <= 0, `${name} overflows at minimum size by ${overflow}`);
  await shot(page, `small-${name}`);
}
step('minimum window size');

await app.close();
assert.deepEqual(errors, []);
step('no console errors');
