// Starts the packaged Mac app and checks that it really runs: node tests/mac-smoke.mjs "<path to Mac Tweaker.app>"
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const profile = await mkdtemp(join(tmpdir(), 'mt-smoke-'));
const child = spawn(join(process.argv[2], 'Contents/MacOS/Mac Tweaker'), ['--remote-debugging-port=9333', `--user-data-dir=${profile}`], { stdio: 'inherit' });
try {
  let browser;
  for (let i = 0; i < 60 && !browser; i += 1) {
    assert.equal(child.exitCode ?? child.signalCode, null, 'the app quit during start');
    browser = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
    if (!browser) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(browser, 'the app did not start within a minute');
  const page = browser.contexts()[0].pages()[0] ?? await browser.contexts()[0].waitForEvent('page');
  await page.locator('html.ready').waitFor();
  assert.equal(await page.title(), 'Mac Tweaker');
  assert.equal(await page.locator('.brand span').textContent(), 'Mac Tweaker');
  const text = await page.evaluate(() => document.body.textContent);
  for (const word of ['Windows', 'Your PC', 'taskbar']) assert.ok(!text.includes(word), `"${word}" is still in the window`);
  assert.equal(await page.locator('.nav-item').count(), 4);
  await page.waitForFunction(() => document.querySelector('#sys-windows').textContent.startsWith('macOS '));
  const system = `${await page.locator('#sys-windows').textContent()} / ${await page.locator('#sys-build').textContent()} / ${await page.locator('#sys-cpu').textContent()} / ${await page.locator('#sys-ram-used').textContent()}`;
  assert.ok(system.includes(process.arch), `not running natively: ${system}`);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.snowEngine.running && window.snowEngine.count > 0), true);
  await mkdir('shots', { recursive: true });
  await page.screenshot({ path: `shots/packaged-${process.arch}.png` });
  console.log(`::notice title=Packaged app runs::${system}`);
} finally {
  child.kill();
}
process.exit(0);
