import { app, BrowserWindow, dialog, ipcMain, Menu, screen, session, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ActionResult, AppInfo, WindowState, WindowsOverview } from '../shared/api.ts';
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings, type SettingsSection } from '../shared/settings.ts';
import { readJson, writeJson } from './jsonFile.ts';
import { getSystemInfo, windowsBuild } from './system.ts';
import { SHORTCUTS } from './windows/definitions.ts';
import { runSystemTool } from './windows/exec.ts';
import { createRegistry } from './windows/registry.ts';
import { createWindowsService, type WindowsService } from './windows/service.ts';

const LOGIN_ITEM = 'WindowsTweaker';
const APP_NAME = process.platform === 'linux' ? 'Linux Tweaker' : 'Windows Tweaker';
const indexFile = join(__dirname, 'renderer', 'index.html');
const indexUrl = pathToFileURL(indexFile).href;

let mainWindow: BrowserWindow | null = null;
let settings: Settings = structuredClone(DEFAULT_SETTINGS);
let service: WindowsService | null = null;

const userFile = (name: string) => join(app.getPath('userData'), name);

/** The Linux app was called Windows Tweaker before, so its settings are in a folder with that name. */
function adoptOldLinuxSettings(): void {
  if (process.platform !== 'linux' || !app.isPackaged || existsSync(userFile('settings.json'))) return;
  for (const name of ['settings.json', 'window.json']) {
    const old = join(app.getPath('appData'), 'Windows Tweaker', name);
    try {
      if (existsSync(old)) copyFileSync(old, userFile(name));
    } catch (error) {
      console.error('Old settings could not be copied:', error);
    }
  }
}

function loadSettings(): void {
  try {
    settings = sanitizeSettings(readJson(userFile('settings.json')).value);
  } catch (error) {
    console.error('Settings could not be read, using defaults:', error);
  }
}

function persist(next: Settings): Settings {
  const startupChanged = next.app.startWithWindows !== settings.app.startWithWindows;
  if (startupChanged) applyLoginItem(next.app.startWithWindows);
  settings = next;
  writeJson(userFile('settings.json'), settings);
  return settings;
}

function applyLoginItem(openAtLogin: boolean): void {
  // Development runs must not register electron.exe to start with Windows.
  if (process.platform !== 'win32' || !app.isPackaged) return;
  // The portable build runs from a temporary folder; register the original file instead.
  const path = process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath;
  app.setLoginItemSettings({ openAtLogin, path, name: LOGIN_ITEM });
}

function windowState(): WindowState {
  return {
    maximized: Boolean(mainWindow?.isMaximized()),
    visible: Boolean(mainWindow?.isVisible() && !mainWindow.isMinimized()),
    focused: Boolean(mainWindow?.isFocused())
  };
}

function savedBounds(): { width: number; height: number; x?: number; y?: number } {
  const fallback = { width: 1360, height: 880 };
  if (!settings.app.rememberWindow) return fallback;
  try {
    const value = readJson(userFile('window.json')).value as { x?: number; y?: number; width?: number; height?: number } | undefined;
    const { x, y, width, height } = value ?? {};
    if (![x, y, width, height].every(Number.isFinite)) return fallback;
    const area = screen.getDisplayMatching({ x: x!, y: y!, width: width!, height: height! }).workArea;
    const visible = x! < area.x + area.width - 100 && x! + width! > area.x + 100 && y! >= area.y - 20 && y! < area.y + area.height - 60;
    return visible ? { x: x!, y: y!, width: width!, height: height! } : { width: width!, height: height! };
  } catch {
    return fallback;
  }
}

function createWindow(): void {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const bounds = savedBounds();
  const window = new BrowserWindow({
    ...bounds,
    // Keep the window on screen with 150 % scaling on small laptops.
    width: Math.min(bounds.width, area.width),
    height: Math.min(bounds.height, area.height),
    minWidth: Math.min(940, area.width),
    minHeight: Math.min(620, area.height),
    show: false,
    frame: false,
    title: APP_NAME,
    icon: join(__dirname, 'icon.png'),
    backgroundColor: settings.appearance.theme === 'dark' ? '#080d18' : '#e9f1fa',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  });
  mainWindow = window;

  window.once('ready-to-show', () => {
    if (settings.app.startMinimized) {
      window.showInactive();
      window.minimize();
      return;
    }
    if (settings.app.startMaximized) window.maximize();
    window.show();
  });

  const notify = () => {
    if (!window.isDestroyed()) window.webContents.send('window:state-changed', windowState());
  };
  for (const name of ['maximize', 'unmaximize', 'minimize', 'restore', 'show', 'hide', 'focus', 'blur']) {
    window.on(name as 'focus', notify);
  }

  window.on('close', () => {
    if (!settings.app.rememberWindow) return;
    try {
      writeJson(userFile('window.json'), window.getNormalBounds());
    } catch (error) {
      console.error('Window position could not be saved:', error);
    }
  });
  window.on('closed', () => {
    mainWindow = null;
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  void window.loadFile(indexFile);
}

function trusted(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return event.sender === mainWindow?.webContents && event.senderFrame?.url.split(/[?#]/)[0] === indexUrl;
}

function handle(channel: string, listener: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    return listener(...args);
  });
}

async function guarded(action: (windows: WindowsService) => Promise<ActionResult>): Promise<ActionResult> {
  if (!service) return { ok: false, message: 'This feature is only available on Windows 10 and 11.' };
  try {
    return await action(service);
  } catch (error) {
    console.error(error);
    return { ok: false, message: error instanceof Error ? error.message : 'The action failed.' };
  }
}

function registerIpc(): void {
  handle('settings:get', () => settings);
  handle('settings:save', (next) => persist(sanitizeSettings(next)));
  handle('settings:reset', (section) => {
    if (section === 'all') return persist(structuredClone(DEFAULT_SETTINGS));
    if (typeof section !== 'string' || !(section in DEFAULT_SETTINGS)) throw new Error('Unknown settings section');
    return persist({ ...settings, [section]: structuredClone(DEFAULT_SETTINGS[section as SettingsSection]) });
  });
  handle('system:info', () => getSystemInfo());
  handle('app:info', (): AppInfo => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
    packaged: app.isPackaged,
    platform: process.platform
  }));
  handle('window:state', () => windowState());
  handle('windows:overview', async (): Promise<WindowsOverview> =>
    service ? service.overview() : { supported: false, tweaks: [], startup: [], plans: [], powerChanged: false, errors: [] });
  handle('windows:set-tweak', (id, enabled) => guarded((w) => w.setTweak(id, enabled)));
  handle('windows:restore-tweak', (id) => guarded((w) => w.restoreTweak(id)));
  handle('windows:set-startup', (id, enabled) => guarded((w) => w.setStartupEntry(id, enabled)));
  handle('windows:set-power', (guid) => guarded((w) => w.setPowerPlan(guid)));
  handle('windows:restore-all', () => guarded((w) => w.restoreAll()));
  handle('windows:shortcut', async (id): Promise<ActionResult> => {
    const target = typeof id === 'string' && Object.hasOwn(SHORTCUTS, id) ? SHORTCUTS[id] : undefined;
    if (process.platform !== 'win32' || !target) return { ok: false, message: 'This shortcut is only available on Windows.' };
    try {
      await shell.openExternal(target);
      return { ok: true, message: 'Opening Windows Settings…' };
    } catch {
      return { ok: false, message: 'Windows could not open that Settings page.' };
    }
  });

  ipcMain.on('window:minimize', (event) => { if (trusted(event)) mainWindow?.minimize(); });
  ipcMain.on('window:close', (event) => { if (trusted(event)) mainWindow?.close(); });
  ipcMain.on('window:toggle-maximize', (event) => {
    if (!trusted(event) || !mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
}

function createService(): WindowsService | null {
  if (process.platform !== 'win32') return null;
  const tail = join('Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  return createWindowsService({
    registry: createRegistry(runSystemTool),
    run: runSystemTool,
    backupFile: userFile('windows-backup.json'),
    build: windowsBuild(),
    startupFolders: {
      user: join(app.getPath('appData'), tail),
      common: join(process.env.ProgramData ?? 'C:\\ProgramData', tail)
    },
    confirm: async (message, detail) => {
      if (!mainWindow) return false;
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'question', title: 'Windows Tweaker', message, detail,
        buttons: ['Apply', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true
      });
      return response === 0;
    }
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.setAppUserModelId('io.windowstweaker.app');
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    adoptOldLinuxSettings();
    loadSettings();
    service = createService();
    registerIpc();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
