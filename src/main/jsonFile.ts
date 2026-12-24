import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Reads JSON. A missing file yields undefined; a damaged one is moved aside and reported. */
export function readJson(file: string): { value: unknown; damaged: boolean } {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { value: undefined, damaged: false };
    throw error;
  }
  try {
    return { value: JSON.parse(text), damaged: false };
  } catch {
    renameSync(file, `${file}.damaged-${Date.now()}`);
    return { value: undefined, damaged: true };
  }
}

/** Atomic write: a crash never leaves a half-written file behind. */
export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf8');
  renameSync(temporary, file);
}
