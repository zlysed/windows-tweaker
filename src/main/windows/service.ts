import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { ActionResult, StartupEntry, TweakState, WindowsOverview } from '../../shared/api.ts';
import { readJson, writeJson } from '../jsonFile.ts';
import { TWEAKS, type TweakDefinition } from './definitions.ts';
import type { Runner } from './exec.ts';
import { activatePlan, listPlans } from './power.ts';
import type { RegValue } from './regFile.ts';
import type { Registry } from './registry.ts';

const CURRENT = 'Software\\Microsoft\\Windows\\CurrentVersion';
const APPROVED = `${CURRENT}\\Explorer\\StartupApproved`;

interface Saved {
  key: string;
  name: string;
  /** null means the value did not exist before. */
  previous: RegValue | null;
}

interface Backup {
  version: 1;
  values: Record<string, Saved>;
  powerPlan: string | null;
}

export interface ServiceOptions {
  registry: Registry;
  run: Runner;
  backupFile: string;
  build: number;
  startupFolders: { user: string; common: string };
  confirm(title: string, detail: string): Promise<boolean>;
}

interface StartupSource extends StartupEntry {
  approvedKey: string;
}

const cancelled: ActionResult = { ok: false, cancelled: true, message: 'Cancelled. Nothing was changed.' };
const done = (message: string): ActionResult => ({ ok: true, message });

function sameValue(a: RegValue | null, b: RegValue | null): boolean {
  return a === null || b === null ? a === b : a.type === b.type && a.data === b.data;
}

/** Task Manager's flag: an odd first byte means the entry is disabled. */
export function isStartupDisabled(value: RegValue | undefined): boolean {
  return value?.type === 'REG_BINARY' && (parseInt(String(value.data).slice(0, 2), 16) & 1) === 1;
}

export function startupFlag(enabled: boolean, now = Date.now()): RegValue {
  if (enabled) return { type: 'REG_BINARY', data: `02${'00'.repeat(11)}` };
  const fileTime = Buffer.alloc(8);
  fileTime.writeBigUInt64LE((BigInt(now) + 11644473600000n) * 10000n);
  return { type: 'REG_BINARY', data: `03000000${fileTime.toString('hex')}` };
}

export function createWindowsService(options: ServiceOptions) {
  const { registry, run, backupFile, confirm } = options;
  let queue: Promise<unknown> = Promise.resolve();

  /** Changes run one at a time so backups cannot race each other. */
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  }

  function loadBackup(): Backup {
    const { value, damaged } = readJson(backupFile);
    if (damaged) throw new Error('The backup file was damaged and has been set aside. No change was made; try again.');
    const data = value as Partial<Backup> | undefined;
    return { version: 1, values: data?.values ?? {}, powerPlan: data?.powerPlan ?? null };
  }

  const saveBackup = (backup: Backup) => writeJson(backupFile, backup);

  async function apply(key: string, name: string, value: RegValue | null): Promise<void> {
    if (value === null) await registry.remove(key, name);
    else await registry.write(key, name, value);
    const actual = (await registry.read(key)).get(name) ?? null;
    if (!sameValue(actual, value)) throw new Error(`Windows did not keep the new value of "${name}".`);
  }

  /** Stores the original value first, then writes. Drops the backup once the original is back. */
  async function change(id: string, key: string, name: string, value: RegValue): Promise<void> {
    const backup = loadBackup();
    const current = (await registry.read(key)).get(name) ?? null;
    if (current && current.type !== value.type) throw new Error(`"${name}" has an unexpected type and was left untouched.`);
    const existing = backup.values[id];
    const saved: Saved = existing ?? { key, name, previous: current };
    backup.values[id] = saved;
    saveBackup(backup);
    await apply(key, name, value);
    if (sameValue(saved.previous, value)) {
      delete backup.values[id];
      saveBackup(backup);
    }
  }

  async function restore(id: string): Promise<void> {
    const backup = loadBackup();
    const saved = backup.values[id];
    if (!saved) throw new Error('There is no backup for this item.');
    await apply(saved.key, saved.name, saved.previous);
    delete backup.values[id];
    saveBackup(backup);
  }

  const available = (tweak: TweakDefinition) => !tweak.minBuild || options.build >= tweak.minBuild;

  function findTweak(id: unknown): TweakDefinition {
    const tweak = TWEAKS.find((entry) => entry.id === id);
    if (!tweak || !available(tweak)) throw new Error('This tweak is not available on this PC.');
    return tweak;
  }

  async function tweakStates(backup: Backup): Promise<TweakState[]> {
    const cache = new Map<string, Map<string, RegValue>>();
    const states: TweakState[] = [];
    for (const tweak of TWEAKS) {
      let values = cache.get(tweak.key);
      if (!values) cache.set(tweak.key, (values = await registry.read(tweak.key)));
      const current = values.get(tweak.value);
      states.push({
        id: tweak.id,
        group: tweak.group,
        title: tweak.title,
        description: tweak.description,
        applies: tweak.applies,
        enabled: Number(current?.data ?? tweak.fallback) === tweak.on,
        changed: `tweak:${tweak.id}` in backup.values,
        available: available(tweak)
      });
    }
    return states;
  }

  async function startupEntries(backup: Backup): Promise<StartupSource[]> {
    const entries: StartupSource[] = [];
    const add = (id: string, name: string, command: string, source: string, approvedKey: string, flags: Map<string, RegValue>, manageable: boolean) => {
      entries.push({ id, name, command, source, approvedKey, manageable, enabled: !isStartupDisabled(flags.get(name)), changed: `startup:${id}` in backup.values });
    };

    const registrySources = [
      { id: 'user', hive: 'HKCU', path: `${CURRENT}\\Run`, approved: 'Run', label: 'Current user', manageable: true },
      { id: 'machine', hive: 'HKLM', path: `${CURRENT}\\Run`, approved: 'Run', label: 'All users (read-only)', manageable: false },
      { id: 'machine32', hive: 'HKLM', path: 'Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', approved: 'Run32', label: 'All users, 32-bit (read-only)', manageable: false }
    ];
    for (const source of registrySources) {
      const approvedKey = `${source.hive}\\${APPROVED}\\${source.approved}`;
      const values = await registry.read(`${source.hive}\\${source.path}`);
      const flags = await registry.read(approvedKey);
      for (const [name, value] of values) {
        add(`${source.id}:${name}`, name, String(value.data), source.label, approvedKey, flags, source.manageable);
      }
    }

    const folders = [
      { id: 'folder', hive: 'HKCU', path: options.startupFolders.user, label: 'Startup folder', manageable: true },
      { id: 'commonfolder', hive: 'HKLM', path: options.startupFolders.common, label: 'Common startup folder (read-only)', manageable: false }
    ];
    for (const folder of folders) {
      const approvedKey = `${folder.hive}\\${APPROVED}\\StartupFolder`;
      const files = await readdir(folder.path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return [] as string[];
        throw error;
      });
      const flags = await registry.read(approvedKey);
      for (const file of files) {
        if (file.toLowerCase() === 'desktop.ini') continue;
        add(`${folder.id}:${file}`, file, join(folder.path, file), folder.label, approvedKey, flags, folder.manageable);
      }
    }
    return entries;
  }

  async function overview(): Promise<WindowsOverview> {
    const result: WindowsOverview = { supported: true, tweaks: [], startup: [], plans: [], powerChanged: false, errors: [] };
    const note = (error: unknown) => result.errors.push(error instanceof Error ? error.message : String(error));
    let backup: Backup = { version: 1, values: {}, powerPlan: null };
    try { backup = loadBackup(); } catch (error) { note(error); }
    try { result.tweaks = await tweakStates(backup); } catch (error) { note(error); }
    try {
      result.startup = (await startupEntries(backup)).map(({ approvedKey: _approvedKey, ...entry }) => entry);
    } catch (error) { note(error); }
    try { result.plans = await listPlans(run); } catch (error) { note(error); }
    result.powerChanged = backup.powerPlan !== null;
    return result;
  }

  return {
    overview: () => serial(overview),

    setTweak: (id: unknown, enabled: unknown) => serial(async () => {
      const tweak = findTweak(id);
      const on = enabled === true;
      const ok = await confirm(`${on ? 'Turn on' : 'Turn off'} "${tweak.title}"?`,
        `Writes ${tweak.value} for your user account only.\nThe previous value is backed up and can be restored.\n${tweak.applies}.`);
      if (!ok) return cancelled;
      await change(`tweak:${tweak.id}`, tweak.key, tweak.value, { type: 'REG_DWORD', data: on ? tweak.on : tweak.off });
      return done(`${tweak.title}: ${on ? 'on' : 'off'}. ${tweak.applies}.`);
    }),

    restoreTweak: (id: unknown) => serial(async () => {
      const tweak = findTweak(id);
      if (!(await confirm(`Restore "${tweak.title}"?`, 'The value from before Windows Tweaker changed it will be written back.'))) return cancelled;
      await restore(`tweak:${tweak.id}`);
      return done(`${tweak.title} restored.`);
    }),

    setStartupEntry: (id: unknown, enabled: unknown) => serial(async () => {
      const entry = (await startupEntries(loadBackup())).find((item) => item.id === id);
      if (!entry?.manageable) throw new Error('This startup entry cannot be changed here.');
      const on = enabled === true;
      const ok = await confirm(`${on ? 'Enable' : 'Disable'} "${entry.name}" at startup?`,
        'This uses the same switch as Task Manager. The entry itself is not deleted.');
      if (!ok) return cancelled;
      await change(`startup:${entry.id}`, entry.approvedKey, entry.name, startupFlag(on));
      // Re-enabling an entry that was enabled before needs no backup, whatever its exact bytes are.
      const backup = loadBackup();
      const saved = backup.values[`startup:${entry.id}`];
      if (saved && isStartupDisabled(saved.previous ?? undefined) === !on) {
        delete backup.values[`startup:${entry.id}`];
        saveBackup(backup);
      }
      return done(`${entry.name} ${on ? 'enabled' : 'disabled'} at startup.`);
    }),

    setPowerPlan: (guid: unknown) => serial(async () => {
      const plans = await listPlans(run);
      const target = plans.find((plan) => plan.guid === guid);
      if (!target) throw new Error('Unknown power plan.');
      if (target.active) return done(`${target.name} is already active.`);
      if (!(await confirm(`Switch to "${target.name}"?`, 'Your current power plan is remembered and can be restored.'))) return cancelled;
      const backup = loadBackup();
      backup.powerPlan ??= plans.find((plan) => plan.active)?.guid ?? null;
      saveBackup(backup);
      await activatePlan(run, target.guid);
      if (backup.powerPlan === target.guid) {
        backup.powerPlan = null;
        saveBackup(backup);
      }
      return done(`Power plan: ${target.name}.`);
    }),

    restoreAll: () => serial(async () => {
      const backup = loadBackup();
      const ids = Object.keys(backup.values);
      const total = ids.length + (backup.powerPlan ? 1 : 0);
      if (total === 0) return done('Nothing to restore.');
      if (!(await confirm(`Restore ${total} change(s)?`, 'Every value Windows Tweaker changed returns to its backed-up state.'))) return cancelled;
      const failures: string[] = [];
      for (const id of ids) {
        try { await restore(id); } catch (error) { failures.push((error as Error).message); }
      }
      if (backup.powerPlan) {
        try {
          await activatePlan(run, backup.powerPlan);
          const latest = loadBackup();
          latest.powerPlan = null;
          saveBackup(latest);
        } catch (error) { failures.push((error as Error).message); }
      }
      return failures.length ? { ok: false, message: `Some items could not be restored: ${failures.join(' ')}` } : done('All changes restored.');
    })
  };
}

export type WindowsService = ReturnType<typeof createWindowsService>;
