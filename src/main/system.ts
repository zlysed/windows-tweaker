import { readFileSync } from 'node:fs';
import os from 'node:os';
import type { SystemInfo } from '../shared/api.ts';

export function windowsBuild(): number {
  return process.platform === 'win32' ? Number(os.release().split('.')[2] ?? 0) : 0;
}

function linuxName(): string {
  try {
    const match = /^PRETTY_NAME="?([^"\n]*)/m.exec(readFileSync('/etc/os-release', 'utf8'));
    if (match?.[1]) return match[1];
  } catch {
    // Fall back to the kernel name below.
  }
  return os.type();
}

/** macOS counts cached files as used memory; Activity Monitor does not. */
function macFreeMemory(): number {
  const { free, fileBacked = 0, purgeable = 0 } = process.getSystemMemoryInfo();
  return Math.min((free + fileBacked + purgeable) * 1024, os.totalmem());
}

export function getSystemInfo(): SystemInfo {
  const isMac = process.platform === 'darwin';
  const cpus = os.cpus();
  let windowsName = process.platform === 'linux' ? linuxName() : os.type();
  if (process.platform === 'win32') {
    windowsName = os.version();
    // Windows 11 still reports "Windows 10" as its product name.
    if (windowsBuild() >= 22000) windowsName = windowsName.replace('Windows 10', 'Windows 11');
  }
  if (isMac) windowsName = `macOS ${process.getSystemVersion()}`;
  return {
    windowsName,
    osRelease: isMac ? process.getSystemVersion() : os.release(),
    arch: os.arch(),
    cpu: cpus[0]?.model.trim() || 'Unknown processor',
    cores: cpus.length,
    totalMemory: os.totalmem(),
    freeMemory: isMac ? macFreeMemory() : os.freemem(),
    uptimeSeconds: os.uptime()
  };
}
