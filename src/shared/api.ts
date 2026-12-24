import type { Settings, SettingsSection } from './settings.ts';

export interface SystemInfo {
  windowsName: string;
  osRelease: string;
  arch: string;
  cpu: string;
  cores: number;
  totalMemory: number;
  freeMemory: number;
  uptimeSeconds: number;
}

export interface AppInfo {
  version: string;
  electron: string;
  chrome: string;
  portable: boolean;
  platform: string;
  packaged: boolean;
}

export interface TweakState {
  id: string;
  group: 'appearance' | 'comfort';
  title: string;
  description: string;
  applies: string;
  enabled: boolean;
  /** True when Windows Tweaker holds a backup of the value from before its change. */
  changed: boolean;
  available: boolean;
}

export interface StartupEntry {
  id: string;
  name: string;
  command: string;
  source: string;
  enabled: boolean;
  manageable: boolean;
  changed: boolean;
}

export interface PowerPlan {
  guid: string;
  name: string;
  active: boolean;
}

export interface WindowsOverview {
  supported: boolean;
  tweaks: TweakState[];
  startup: StartupEntry[];
  plans: PowerPlan[];
  powerChanged: boolean;
  errors: string[];
}

export interface ActionResult {
  ok: boolean;
  cancelled?: boolean;
  message: string;
}

export interface WindowState {
  maximized: boolean;
  visible: boolean;
  focused: boolean;
}

export interface TweakerBridge {
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<Settings>;
  resetSettings(section: SettingsSection | 'all'): Promise<Settings>;
  getSystemInfo(): Promise<SystemInfo>;
  getAppInfo(): Promise<AppInfo>;
  getWindowsOverview(): Promise<WindowsOverview>;
  setTweak(id: string, enabled: boolean): Promise<ActionResult>;
  restoreTweak(id: string): Promise<ActionResult>;
  setStartupEntry(id: string, enabled: boolean): Promise<ActionResult>;
  setPowerPlan(guid: string): Promise<ActionResult>;
  restoreAll(): Promise<ActionResult>;
  openShortcut(id: string): Promise<ActionResult>;
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
  getWindowState(): Promise<WindowState>;
  onWindowState(listener: (state: WindowState) => void): void;
}
