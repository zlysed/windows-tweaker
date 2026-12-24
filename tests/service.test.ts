import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RegValue } from '../src/main/windows/regFile.ts';
import type { Registry } from '../src/main/windows/registry.ts';
import { createWindowsService, isStartupDisabled } from '../src/main/windows/service.ts';

const ADVANCED = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const APPROVED = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
const A = '381b4222-f694-41f0-9685-ff5bb260df2e';
const B = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';

function setup(options: { accept?: boolean; build?: number; failWrites?: boolean } = {}) {
  const store = new Map<string, Map<string, RegValue>>();
  const key = (k: string) => store.get(k) ?? store.set(k, new Map()).get(k)!;
  const registry: Registry = {
    read: async (k) => new Map(key(k)),
    write: async (k, name, value) => {
      if (options.failWrites) throw new Error('denied');
      key(k).set(name, value);
    },
    remove: async (k, name) => { key(k).delete(name); }
  };
  let active = A;
  const folder = mkdtempSync(join(tmpdir(), 'wt-'));
  const backupFile = join(folder, 'backup.json');
  const service = createWindowsService({
    registry,
    backupFile,
    build: options.build ?? 26100,
    startupFolders: { user: join(folder, 'none'), common: join(folder, 'none2') },
    confirm: async () => options.accept ?? true,
    run: async (_tool, args) => {
      if (args[0] === '/setactive') active = args[1]!;
      const list = [A, B].map((g) => `GUID: ${g}  (Plan)${g === active ? ' *' : ''}`).join('\n');
      return { code: 0, stdout: Buffer.from(list), stderr: Buffer.alloc(0) };
    }
  });
  return { service, key, backupFile, active: () => active };
}

const tweak = async (s: ReturnType<typeof setup>['service'], id: string) => (await s.overview()).tweaks.find((t) => t.id === id)!;

test('a value that did not exist is removed again on restore', async () => {
  const { service, key } = setup();
  await service.setTweak('file-extensions', true);
  assert.equal(key(ADVANCED).get('HideFileExt')!.data, 0);
  assert.equal((await tweak(service, 'file-extensions')).changed, true);
  await service.restoreTweak('file-extensions');
  assert.equal(key(ADVANCED).has('HideFileExt'), false);
  assert.equal((await tweak(service, 'file-extensions')).changed, false);
});

test('the first original value survives repeated toggling; restore all returns it', async () => {
  const { service, key, active } = setup();
  key(ADVANCED).set('LaunchTo', { type: 'REG_DWORD', data: 3 });
  await service.setTweak('this-pc', true);
  await service.setTweak('this-pc', false);
  await service.setPowerPlan(B);
  assert.equal(active(), B);
  const result = await service.restoreAll();
  assert.equal(result.ok, true);
  assert.equal(key(ADVANCED).get('LaunchTo')!.data, 3);
  assert.equal(active(), A);
});

test('cancelling the confirmation changes nothing', async () => {
  const { service, key, active } = setup({ accept: false });
  assert.equal((await service.setTweak('hidden-files', true)).cancelled, true);
  assert.equal((await service.setPowerPlan(B)).cancelled, true);
  assert.equal(key(ADVANCED).size, 0);
  assert.equal(active(), A);
});

test('startup entries are switched off without being deleted', async () => {
  const { service, key } = setup();
  key(RUN).set('Chat App', { type: 'REG_SZ', data: 'C:\\chat.exe' });
  await service.setStartupEntry('user:Chat App', false);
  assert.ok(isStartupDisabled(key(APPROVED).get('Chat App')));
  assert.ok(key(RUN).has('Chat App'));
  assert.equal((await service.overview()).startup[0]!.enabled, false);
  await service.setStartupEntry('user:Chat App', true);
  const entry = (await service.overview()).startup[0]!;
  assert.deepEqual([entry.enabled, entry.changed], [true, false]);
});

test('rejects unknown ids, unsupported builds, read-only entries and odd value types', async () => {
  const { service, key } = setup({ build: 19045 });
  await assert.rejects(service.setTweak('nope', true));
  await assert.rejects(service.setTweak('taskbar-left', true));
  await assert.rejects(service.setStartupEntry('machine:x', false));
  await assert.rejects(service.setPowerPlan('x; calc'));
  key(ADVANCED).set('Hidden', { type: 'REG_SZ', data: 'odd' });
  await assert.rejects(service.setTweak('hidden-files', true), /unexpected type/);
});

test('the backup exists before a write that fails; a damaged backup blocks writes', async () => {
  const failing = setup({ failWrites: true });
  await assert.rejects(failing.service.setTweak('hidden-files', true), /denied/);
  assert.equal((await tweak(failing.service, 'hidden-files')).changed, true);

  const damaged = setup();
  writeFileSync(damaged.backupFile, '{oops');
  await assert.rejects(damaged.service.setTweak('hidden-files', true), /damaged/);
  assert.equal(damaged.key(ADVANCED).size, 0);
});
