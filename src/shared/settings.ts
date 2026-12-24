export type Quality = 'low' | 'medium' | 'high';
export type Theme = 'dark' | 'light';
export type PageId = 'dashboard' | 'snow' | 'appearance' | 'tweaks' | 'settings';

export interface SnowSettings {
  enabled: boolean;
  count: number;
  speed: number;
  wind: number;
  size: number;
  gravity: number;
  repulsion: number;
  collision: number;
  accumulation: number;
  quality: Quality;
}

export interface AppearanceSettings {
  theme: Theme;
  glass: boolean;
  blur: number;
  transparency: number;
  accent: string;
  animations: boolean;
}

export interface BehaviourSettings {
  startWithWindows: boolean;
  startMinimized: boolean;
  startMaximized: boolean;
  rememberWindow: boolean;
  startPage: PageId;
}

export interface Settings {
  snow: SnowSettings;
  appearance: AppearanceSettings;
  app: BehaviourSettings;
}

export type SettingsSection = keyof Settings;

export const DEFAULT_SETTINGS: Settings = {
  snow: {
    enabled: true,
    count: 180,
    speed: 100,
    wind: 15,
    size: 100,
    gravity: 100,
    repulsion: 100,
    collision: 50,
    accumulation: 55,
    quality: 'medium'
  },
  appearance: {
    theme: 'dark',
    glass: true,
    blur: 20,
    transparency: 28,
    accent: '#79baff',
    animations: true
  },
  app: {
    startWithWindows: false,
    startMinimized: false,
    startMaximized: false,
    rememberWindow: true,
    startPage: 'dashboard'
  }
};

export const RANGES = {
  'snow.count': [20, 600],
  'snow.speed': [25, 200],
  'snow.wind': [-100, 100],
  'snow.size': [50, 200],
  'snow.gravity': [20, 250],
  'snow.repulsion': [0, 200],
  'snow.collision': [0, 100],
  'snow.accumulation': [0, 100],
  'appearance.blur': [0, 40],
  'appearance.transparency': [0, 70]
} as const satisfies Record<string, readonly [number, number]>;

const CHOICES: Record<string, readonly string[]> = {
  'snow.quality': ['low', 'medium', 'high'],
  'appearance.theme': ['dark', 'light'],
  'app.startPage': ['dashboard', 'snow', 'appearance', 'tweaks', 'settings']
};

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/** Builds a complete, valid settings object from untrusted input (disk or IPC). */
export function sanitizeSettings(input: unknown): Settings {
  const source = asRecord(input);
  const result = structuredClone(DEFAULT_SETTINGS);
  for (const section of Object.keys(result) as SettingsSection[]) {
    const incoming = asRecord(source[section]);
    const target = result[section] as unknown as Record<string, unknown>;
    for (const key of Object.keys(target)) {
      const value = incoming[key];
      const path = `${section}.${key}`;
      const fallback = target[key];
      if (typeof fallback === 'boolean') {
        if (typeof value === 'boolean') target[key] = value;
      } else if (typeof fallback === 'number') {
        const [min, max] = RANGES[path as keyof typeof RANGES];
        if (typeof value === 'number' && Number.isFinite(value)) {
          target[key] = Math.round(Math.min(max, Math.max(min, value)));
        }
      } else if (typeof value === 'string') {
        const allowed = CHOICES[path];
        if (allowed ? allowed.includes(value) : /^#[0-9a-f]{6}$/i.test(value)) target[key] = value;
      }
    }
  }
  return result;
}
