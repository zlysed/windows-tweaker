import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRegExport, type RegValue } from './regFile.ts';
import type { Runner } from './exec.ts';

export interface Registry {
  /** Values of a key; an empty map when the key does not exist. Throws when it cannot be read. */
  read(key: string): Promise<Map<string, RegValue>>;
  write(key: string, name: string, value: RegValue): Promise<void>;
  remove(key: string, name: string): Promise<void>;
}

export function createRegistry(run: Runner): Registry {
  async function read(key: string): Promise<Map<string, RegValue>> {
    const folder = await mkdtemp(join(tmpdir(), 'windows-tweaker-'));
    try {
      const file = join(folder, 'key.reg');
      const result = await run('reg.exe', ['export', key, file, '/y']);
      if (result.code === 0) {
        const bytes = await readFile(file);
        const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
        return parseRegExport(bytes.toString(utf16 ? 'utf16le' : 'utf8'), key);
      }
      // Export failed: only an absent key may be treated as empty.
      const probe = await run('reg.exe', ['query', key]);
      if (probe.code === 0) throw new Error(`Could not read ${key}`);
      return new Map();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  async function write(key: string, name: string, value: RegValue): Promise<void> {
    if (value.type === 'OTHER') throw new Error(`Unsupported registry type for ${name}`);
    const result = await run('reg.exe', ['add', key, '/v', name, '/t', value.type, '/d', String(value.data), '/f']);
    if (result.code !== 0) throw new Error(`Windows refused to write "${name}".`);
  }

  async function remove(key: string, name: string): Promise<void> {
    if (!(await read(key)).has(name)) return;
    const result = await run('reg.exe', ['delete', key, '/v', name, '/f']);
    if (result.code !== 0) throw new Error(`Windows refused to remove "${name}".`);
  }

  return { read, write, remove };
}
