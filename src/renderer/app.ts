import type { PageId, Settings, SettingsSection } from '../shared/settings.ts';
import { RANGES } from '../shared/settings.ts';
import { refreshSystemInfo } from './pages/dashboard.ts';
import { initTweaks, refreshTweaks } from './pages/tweaks.ts';
import { SnowEngine } from './snow/engine.ts';
import { bridge, current, loadSettings, reset, subscribe, update } from './store.ts';
import { $, $$, toast } from './ui/dom.ts';

declare global {
  interface Window { snowEngine?: SnowEngine }
}

const UNITS: Record<string, string> = {
  'snow.count': '', 'snow.speed': '%', 'snow.wind': '%', 'snow.size': '%', 'snow.gravity': '%',
  'snow.repulsion': '%', 'snow.collision': '%', 'snow.accumulation': '%',
  'appearance.blur': ' px', 'appearance.transparency': '%'
};

let engine: SnowEngine;
let windowsFeatures = false;
let appName = 'Windows Tweaker';

function value(settings: Settings, path: string): unknown {
  const [section, key] = path.split('.') as [SettingsSection, string];
  return (settings[section] as unknown as Record<string, unknown>)[key];
}

function label(path: string, raw: number): string {
  if ((path === 'snow.collision' || path === 'snow.accumulation' || path === 'snow.repulsion') && raw === 0) return 'Off';
  if (path === 'snow.wind' && raw !== 0) return `${Math.abs(raw)}% ${raw < 0 ? '←' : '→'}`;
  return `${raw}${UNITS[path] ?? ''}`;
}

function bindControls(): void {
  for (const input of $$<HTMLInputElement | HTMLSelectElement>('[data-bind]')) {
    const path = input.dataset.bind!;
    if (input instanceof HTMLInputElement && input.type === 'range') {
      const [min, max] = RANGES[path as keyof typeof RANGES];
      input.min = String(min);
      input.max = String(max);
    }
    input.addEventListener(input instanceof HTMLInputElement && input.type === 'range' ? 'input' : 'change', () => {
      if (input instanceof HTMLInputElement && input.type === 'checkbox') update(path, input.checked);
      else if (input instanceof HTMLInputElement && input.type === 'range') update(path, Number(input.value));
      else update(path, input.value);
    });
  }
  for (const button of $$<HTMLButtonElement>('[data-set]')) {
    button.addEventListener('click', () => update(button.dataset.set!, button.dataset.value));
  }
}

function applySettings(settings: Settings): void {
  const { appearance, snow } = settings;
  for (const input of $$<HTMLInputElement | HTMLSelectElement>('[data-bind]')) {
    const path = input.dataset.bind!;
    const v = value(settings, path);
    if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = v === true;
    else input.value = String(v);
    if (input instanceof HTMLInputElement && input.type === 'range') {
      const output = document.querySelector(`output[data-for="${path}"]`);
      if (output) output.textContent = label(path, v as number);
      input.style.setProperty('--fill', `${((Number(v) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`);
    }
  }
  for (const button of $$<HTMLButtonElement>('[data-set]')) {
    button.setAttribute('aria-pressed', String(value(settings, button.dataset.set!) === button.dataset.value));
  }
  const root = document.documentElement;
  root.dataset.theme = appearance.theme;
  root.classList.toggle('no-glass', !appearance.glass);
  root.classList.toggle('no-animations', !appearance.animations);
  root.style.setProperty('--accent', appearance.accent);
  root.style.setProperty('--blur', `${appearance.blur}px`);
  root.style.setProperty('--panel-alpha', String(appearance.glass ? 1 - appearance.transparency / 100 : 1));
  $<HTMLInputElement>('#blur-range').disabled = !appearance.glass;
  $<HTMLInputElement>('#transparency-range').disabled = !appearance.glass;
  engine.configure(snow, appearance.theme === 'dark');
  $('#snow-toggle').setAttribute('aria-pressed', String(snow.enabled));
  $('#snow-toggle-label').textContent = snow.enabled ? 'Snow on' : 'Snow off';
  $('#dash-snow').textContent = snow.enabled ? `${snow.count} flakes` : 'Off';
}

function showPage(page: PageId): void {
  for (const section of $$('.page')) section.classList.toggle('active', section.id === `page-${page}`);
  for (const button of $$<HTMLButtonElement>('.nav-item')) {
    const active = button.dataset.page === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('#content-scroll').scrollTop = 0;
  if (windowsFeatures && (page === 'dashboard' || page === 'tweaks')) void refreshTweaks();
  if (page === 'dashboard') void refreshSystemInfo();
}

/** The Linux build has its own name and wording; the shared markup is written for Windows. */
const LINUX_WORDING = [
  ['Windows Tweaker', 'Linux Tweaker'],
  ['Your PC and your tweaks at a glance.', 'Your PC at a glance.']
] as const;

function applyLinuxName(): void {
  appName = 'Linux Tweaker';
  document.title = appName;
  // The small title bar logo is a penguin here, like the Linux app icon.
  $('#i-logo').innerHTML = '<path d="M12 2.500c-2.900 0-4.500 2.100-4.500 4.700 0 2.300-.8 3.400-1.900 5C4.500 13.800 4 15.200 4 16.700M12 2.500c2.900 0 4.500 2.100 4.500 4.700 0 2.300.8 3.400 1.900 5 1.100 1.600 1.600 3 1.600 4.500M10.300 7v.3M13.700 7v.3M10.200 9.700h3.600L12 11.700ZM8.400 17c-.5-2.600 1-4.800 3.600-4.800s4.100 2.200 3.600 4.800M10.500 20.500c0-1.700-1.500-3-3.300-3S4 18.800 4 20.500ZM20 20.500c0-1.700-1.400-3-3.200-3s-3.300 1.300-3.300 3Z"/>';
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode;
    for (const [from, to] of LINUX_WORDING) {
      if (node.nodeValue?.includes(from)) node.nodeValue = node.nodeValue.replaceAll(from, to);
    }
  }
  $('[data-bind="app.startPage"] option[value="tweaks"]').remove();
}

async function init(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('#snow-canvas');
  await loadSettings();
  engine = new SnowEngine(canvas, current().snow);
  window.snowEngine = engine;
  bindControls();
  subscribe(applySettings);
  applySettings(current());

  for (const button of $$<HTMLButtonElement>('[data-page]')) button.addEventListener('click', () => showPage(button.dataset.page as PageId));
  for (const button of $$<HTMLButtonElement>('[data-reset]')) {
    button.addEventListener('click', async () => {
      const section = button.dataset.reset as SettingsSection | 'all';
      if (section === 'all' && !confirm(appName === 'Linux Tweaker' ? 'Reset all app settings?' : 'Reset all app settings? Windows tweaks are not affected.')) return;
      await reset(section);
      if (section === 'snow' || section === 'all') engine.reset();
      toast(section === 'all' ? 'All app settings restored to defaults.' : 'Defaults restored.');
    });
  }

  $('#snow-toggle').addEventListener('click', () => update('snow.enabled', !current().snow.enabled));
  $('#minimize-window').addEventListener('click', () => bridge.minimize());
  $('#maximize-window').addEventListener('click', () => bridge.toggleMaximize());
  $('#close-window').addEventListener('click', () => bridge.close());

  let windowState = await bridge.getWindowState();
  const applyWindowState = () => {
    // No user-facing pause: this only saves power while the window cannot be seen.
    engine.setSuspended(document.hidden || !windowState.visible);
    $('#maximize-window').setAttribute('aria-label', windowState.maximized ? 'Restore' : 'Maximize');
  };
  bridge.onWindowState((state) => {
    windowState = state;
    applyWindowState();
  });
  document.addEventListener('visibilitychange', applyWindowState);
  applyWindowState();

  const info = await bridge.getAppInfo();
  if (info.platform === 'win32') initTweaks();
  const isWindows = info.platform === 'win32';
  windowsFeatures = isWindows;
  if (!isWindows) {
    // Windows-only features are removed rather than shown as if they worked.
    for (const element of $$('[data-page="tweaks"], #page-tweaks, [data-windows-only]')) {
      (element.closest('li') ?? element).remove();
    }
    $('#sys-label').textContent = 'System';
    if (info.platform === 'linux') applyLinuxName();
  }
  for (const element of $$('[data-version]')) element.textContent = info.version;
  $('#about-runtime').textContent = `Electron ${info.electron} · Chromium ${info.chrome}${info.portable ? ' · Portable' : ''}`;

  showPage(!isWindows && current().app.startPage === 'tweaks' ? 'dashboard' : current().app.startPage);
  setInterval(() => {
    if (document.hidden) return;
    $('#live-count').textContent = String(engine.count);
    $('#live-fps').textContent = engine.running ? `${engine.fps} FPS` : 'Off';
  }, 500);
  setInterval(() => {
    if (!document.hidden && $('#page-dashboard').classList.contains('active')) void refreshSystemInfo();
  }, 5000);
  document.documentElement.classList.add('ready');
}

init().catch((error) => {
  console.error(error);
  toast(`${appName} could not start correctly.`, true);
});
