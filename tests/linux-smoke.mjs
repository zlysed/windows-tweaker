// Starts the packaged AppImage and checks that it really runs: node tests/linux-smoke.mjs <path to AppImage>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

// A fresh config folder that only holds settings from the app's time as "Windows Tweaker".
const config = await mkdtemp(join(tmpdir(), 'lt-smoke-'));
await mkdir(join(config, 'Windows Tweaker'));
await writeFile(join(config, 'Windows Tweaker', 'settings.json'), JSON.stringify({ snow: { count: 333 } }));

const child = spawn(resolve(process.argv[2]), ['--remote-debugging-port=9333'], { stdio: 'inherit', detached: true, env: { ...process.env, XDG_CONFIG_HOME: config } });
try {
  let browser;
  for (let i = 0; i < 60 && !browser; i += 1) {
    assert.equal(child.exitCode ?? child.signalCode, null, 'the app quit during start');
    browser = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
    if (!browser) await new Promise((done) => setTimeout(done, 1000));
  }
  assert.ok(browser, 'the app did not start within a minute');
  const page = browser.contexts()[0].pages()[0] ?? await browser.contexts()[0].waitForEvent('page');
  await page.locator('html.ready').waitFor();
  assert.equal(await page.title(), 'Linux Tweaker');
  assert.equal(await page.locator('.brand span').textContent(), 'Linux Tweaker');
  const text = await page.evaluate(() => document.body.textContent);
  assert.ok(!text.includes('Windows'), '"Windows" is still in the window');
  assert.equal(await page.locator('.nav-item').count(), 4);
  assert.equal(await page.locator('[data-bind="snow.count"]').inputValue(), '333', 'the old settings were not kept');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.snowEngine.running && window.snowEngine.count > 0), true);
  await mkdir('shots', { recursive: true });
  await page.screenshot({ path: 'shots/packaged-linux.png' });
  console.log(`::notice title=Packaged app runs::${await page.locator('#sys-windows').textContent()}`);
} finally {
  try { process.kill(-child.pid); } catch { /* already gone */ }
}
process.exit(0);
