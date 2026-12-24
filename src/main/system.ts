import os from 'node:os';
import type { SystemInfo } from '../shared/api.ts';

export function windowsBuild(): number {
  return process.platform === 'win32' ? Number(os.release().split('.')[2] ?? 0) : 0;
}

export function getSystemInfo(): SystemInfo {
  const cpus = os.cpus();
  let windowsName = `${os.type()} (not Windows)`;
  if (process.platform === 'win32') {
    windowsName = os.version();
    // Windows 11 still reports "Windows 10" as its product name.
    if (windowsBuild() >= 22000) windowsName = windowsName.replace('Windows 10', 'Windows 11');
  }
  return {
    windowsName,
    osRelease: os.release(),
    arch: os.arch(),
    cpu: cpus[0]?.model.trim() || 'Unknown processor',
    cores: cpus.length,
    totalMemory: os.totalmem(),
    freeMemory: os.freemem(),
    uptimeSeconds: os.uptime()
  };
}
