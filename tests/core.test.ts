import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readJson, writeJson } from '../src/main/jsonFile.ts';
import { parsePlans } from '../src/main/windows/power.ts';
import { parseRegExport } from '../src/main/windows/regFile.ts';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/shared/settings.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wt-'));

test('settings: defaults, clamping and rejection of junk', () => {
  assert.deepEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS);
  const result = sanitizeSettings({ snow: { count: 99999, wind: -500, quality: 'ultra', enabled: 'no' }, appearance: { accent: 'red;x' }, app: { startPage: 'x' }, extra: 1 });
  assert.equal(result.snow.count, 600);
  assert.equal(result.snow.wind, -100);
  assert.equal(result.snow.quality, 'medium');
  assert.equal(result.snow.enabled, true);
  assert.equal(result.appearance.accent, DEFAULT_SETTINGS.appearance.accent);
  assert.equal(result.app.startPage, 'dashboard');
  assert.ok(!('extra' in result));
});

test('json file: round trip, missing file, damaged file is set aside', () => {
  const file = join(folder(), 'a', 'settings.json');
  assert.deepEqual(readJson(file), { value: undefined, damaged: false });
  writeJson(file, { a: 1 });
  assert.deepEqual(readJson(file).value, { a: 1 });
  writeFileSync(file, '{broken');
  assert.equal(readJson(file).damaged, true);
  assert.throws(() => readFileSync(file));
});

test('reg export parser reads only the requested key', () => {
  const text = [
    'Windows Registry Editor Version 5.00', '',
    '[HKEY_CURRENT_USER\\Software\\Test]',
    '"Num"=dword:0000000a',
    '"Prüfung \\"x\\""="C:\\\\Program Files\\\\a.exe"',
    '"Bin"=hex:03,00,00,00,\\', '  aa,bb',
    '"Exp"=hex(2):25,00,41,00,25,00,00,00', '',
    '[HKEY_CURRENT_USER\\Software\\Test\\Sub]',
    '"Num"=dword:00000001'
  ].join('\r\n');
  const values = parseRegExport(text, 'HKCU\\Software\\Test');
  assert.deepEqual(values.get('Num'), { type: 'REG_DWORD', data: 10 });
  assert.deepEqual(values.get('Prüfung "x"'), { type: 'REG_SZ', data: 'C:\\Program Files\\a.exe' });
  assert.deepEqual(values.get('Bin'), { type: 'REG_BINARY', data: '03000000aabb' });
  assert.deepEqual(values.get('Exp'), { type: 'REG_EXPAND_SZ', data: '%A%' });
  assert.equal(values.size, 4);
});

test('power plan list is parsed independently of the Windows language', () => {
  const plans = parsePlans('GUID des Energieschemas: 381b4222-f694-41f0-9685-ff5bb260df2e  (Ausbalanciert) *\r\nPower Scheme GUID: 11111111-2222-3333-4444-555555555555  (My Plan)\r\n');
  assert.deepEqual(plans.map((p) => [p.name, p.active]), [['Balanced', true], ['My Plan', false]]);
});
