import { contextBridge, ipcRenderer } from 'electron';
import type { TweakerBridge, WindowState } from '../shared/api.ts';

const bridge: TweakerBridge = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  resetSettings: (section) => ipcRenderer.invoke('settings:reset', section),
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getWindowsOverview: () => ipcRenderer.invoke('windows:overview'),
  setTweak: (id, enabled) => ipcRenderer.invoke('windows:set-tweak', id, enabled),
  restoreTweak: (id) => ipcRenderer.invoke('windows:restore-tweak', id),
  setStartupEntry: (id, enabled) => ipcRenderer.invoke('windows:set-startup', id, enabled),
  setPowerPlan: (guid) => ipcRenderer.invoke('windows:set-power', guid),
  restoreAll: () => ipcRenderer.invoke('windows:restore-all'),
  openShortcut: (id) => ipcRenderer.invoke('windows:shortcut', id),
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  getWindowState: () => ipcRenderer.invoke('window:state'),
  onWindowState: (listener) => {
    ipcRenderer.on('window:state-changed', (_event, state: WindowState) => listener(state));
  }
};

contextBridge.exposeInMainWorld('tweaker', bridge);
