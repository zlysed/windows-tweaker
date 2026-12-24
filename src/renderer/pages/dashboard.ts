import type { WindowsOverview } from '../../shared/api.ts';
import { bridge } from '../store.ts';
import { $, h } from '../ui/dom.ts';

const gib = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

export async function refreshSystemInfo(): Promise<void> {
  const info = await bridge.getSystemInfo();
  $('#sys-windows').textContent = info.windowsName;
  $('#sys-build').textContent = `Version ${info.osRelease} · ${info.arch}`;
  $('#sys-cpu').textContent = info.cpu;
  $('#sys-cores').textContent = `${info.cores} logical processors`;
  $('#sys-ram').textContent = gib(info.totalMemory);
  const used = info.totalMemory - info.freeMemory;
  $('#sys-ram-used').textContent = `${gib(used)} in use`;
  $<HTMLProgressElement>('#sys-ram-bar').value = used / info.totalMemory;
  const hours = Math.floor(info.uptimeSeconds / 3600);
  $('#sys-uptime').textContent = hours >= 48 ? `${Math.floor(hours / 24)} days` : `${hours} h ${Math.floor((info.uptimeSeconds % 3600) / 60)} min`;
}

export function renderActiveTweaks(overview: WindowsOverview): void {
  const list = $('#active-tweaks');
  const items = overview.tweaks.filter((tweak) => tweak.available && tweak.enabled).map((tweak) => ({ name: tweak.title, changed: tweak.changed }));
  list.replaceChildren(...items.map((item) =>
    h('li', '', h('span', '', item.name), h('em', item.changed ? 'tag accent' : 'tag', item.changed ? 'Changed here' : 'Windows'))));
  if (!items.length) {
    list.append(h('li', 'empty', overview.supported ? 'None of the offered tweaks is currently on.' : 'Tweaks are only available on Windows.'));
  }
  const changed = overview.tweaks.filter((t) => t.changed).length + overview.startup.filter((s) => s.changed).length + (overview.powerChanged ? 1 : 0);
  $('#change-count').textContent = String(changed);
}
