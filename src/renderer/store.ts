import type { TweakerBridge } from '../shared/api.ts';
import { sanitizeSettings, type Settings, type SettingsSection } from '../shared/settings.ts';
import { toast } from './ui/dom.ts';

declare global {
  interface Window { tweaker: TweakerBridge }
}

export const bridge = window.tweaker;

type Listener = (settings: Settings) => void;
const listeners: Listener[] = [];
let settings: Settings;
let saveTimer = 0;

export const current = (): Settings => settings;
export function subscribe(listener: Listener): void { listeners.push(listener); }
const emit = () => listeners.forEach((listener) => listener(settings));

export async function loadSettings(): Promise<void> {
  settings = await bridge.getSettings();
  emit();
}

async function flush(): Promise<void> {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try {
    await bridge.saveSettings(settings);
  } catch (error) {
    console.error(error);
    toast('Your settings could not be saved.', true);
  }
}

/** Applies immediately, writes to disk shortly afterwards. */
export function update(path: string, value: unknown): void {
  const [section, key] = path.split('.') as [SettingsSection, string];
  settings = sanitizeSettings({ ...settings, [section]: { ...settings[section], [key]: value } });
  emit();
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flush(), 250);
}

export async function reset(section: SettingsSection | 'all'): Promise<void> {
  clearTimeout(saveTimer);
  await bridge.saveSettings(settings);
  settings = await bridge.resetSettings(section);
  emit();
}

window.addEventListener('beforeunload', () => { if (saveTimer) void flush(); });
