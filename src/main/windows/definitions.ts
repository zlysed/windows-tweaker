const CURRENT = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion';
const ADVANCED = `${CURRENT}\\Explorer\\Advanced`;
const PERSONALIZE = `${CURRENT}\\Themes\\Personalize`;

export interface TweakDefinition {
  id: string;
  group: 'appearance' | 'comfort';
  title: string;
  description: string;
  applies: string;
  key: string;
  value: string;
  on: number;
  off: number;
  /** What Windows does when the value does not exist. */
  fallback: number;
  minBuild?: number;
}

const EXPLORER = 'Reopen File Explorer (or sign out) to see it';
const SIGN_OUT = 'Some apps update only after signing out';

/** The complete allow-list of registry values this app may toggle. All are per-user. */
export const TWEAKS: readonly TweakDefinition[] = [
  { id: 'apps-dark', group: 'appearance', title: 'Dark mode for apps', description: 'Apps that follow Windows use their dark theme.', applies: SIGN_OUT, key: PERSONALIZE, value: 'AppsUseLightTheme', on: 0, off: 1, fallback: 1 },
  { id: 'system-dark', group: 'appearance', title: 'Dark mode for Windows', description: 'Taskbar and Start menu use the dark theme.', applies: SIGN_OUT, key: PERSONALIZE, value: 'SystemUsesLightTheme', on: 0, off: 1, fallback: 1 },
  { id: 'transparency', group: 'appearance', title: 'Transparency effects', description: 'Translucent taskbar, Start menu and flyouts.', applies: SIGN_OUT, key: PERSONALIZE, value: 'EnableTransparency', on: 1, off: 0, fallback: 1 },
  { id: 'taskbar-left', group: 'appearance', title: 'Left-aligned taskbar', description: 'Move Start and pinned apps to the left edge.', applies: 'Usually immediate', key: ADVANCED, value: 'TaskbarAl', on: 0, off: 1, fallback: 1, minBuild: 22000 },
  { id: 'file-extensions', group: 'comfort', title: 'Show file extensions', description: 'See .exe, .txt and other endings in File Explorer.', applies: EXPLORER, key: ADVANCED, value: 'HideFileExt', on: 0, off: 1, fallback: 1 },
  { id: 'hidden-files', group: 'comfort', title: 'Show hidden files', description: 'Display hidden files and folders. Protected system files stay hidden.', applies: EXPLORER, key: ADVANCED, value: 'Hidden', on: 1, off: 2, fallback: 2 },
  { id: 'this-pc', group: 'comfort', title: 'Open Explorer to This PC', description: 'Start File Explorer at your drives instead of Home.', applies: EXPLORER, key: ADVANCED, value: 'LaunchTo', on: 1, off: 2, fallback: 2 },
  { id: 'clock-seconds', group: 'comfort', title: 'Seconds in taskbar clock', description: 'Show seconds next to hours and minutes.', applies: 'May require signing out; needs a recent Windows build', key: ADVANCED, value: 'ShowSecondsInSystemClock', on: 1, off: 0, fallback: 0 }
];

export const SHORTCUTS: Readonly<Record<string, string>> = {
  personalization: 'ms-settings:personalization',
  colors: 'ms-settings:colors',
  display: 'ms-settings:display',
  startup: 'ms-settings:startupapps',
  power: 'ms-settings:powersleep',
  storage: 'ms-settings:storagesense',
  sound: 'ms-settings:sound',
  notifications: 'ms-settings:notifications',
  bluetooth: 'ms-settings:bluetooth',
  taskbar: 'ms-settings:taskbar',
  about: 'ms-settings:about'
};
