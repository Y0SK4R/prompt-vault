'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['focus-search', 'new-prompt', 'window-focus', 'open-settings'];

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  saveSync: (data) => ipcRenderer.sendSync('data:save-sync', data),
  copy: (text) => ipcRenderer.invoke('clipboard:write', text),
  applySettings: (settings) => ipcRenderer.invoke('settings:apply', settings),
  exportFile: (data) => ipcRenderer.invoke('data:export', data),
  importFile: () => ipcRenderer.invoke('data:import'),
  exportMarkdown: (fileName, text) => ipcRenderer.invoke('prompt:export-md', fileName, text),
  openDataFolder: () => ipcRenderer.invoke('data:open-folder'),
  window: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close')
  },
  on: (channel, callback) => {
    if (!EVENTS.includes(channel)) return () => {};
    const listener = (_event, ...args) => callback(...args);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
