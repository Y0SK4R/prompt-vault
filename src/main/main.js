'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  clipboard,
  dialog,
  shell,
  screen
} = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Store = require('./store');

const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, 'assets', 'icon.png');
const TRAY_ICON = path.join(ROOT, 'assets', 'tray.png');

// Screenshot mode (used to make README images): throwaway data, fixed size, no translucency.
const SCREENSHOT = process.env.PV_SCREENSHOT || '';
if (SCREENSHOT) {
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-vault-shot-')));
}

const DEFAULT_HOTKEY = 'CommandOrControl+Shift+Space';
let win = null;
let tray = null;
let store = null;
let quitting = false;
let lastMarkdownDir = ''; // the folder of the last Markdown export, so the next one opens there
let settings = { theme: 'system', hotkey: DEFAULT_HOTKEY, closeToTray: true, launchAtLogin: false };

/** Translucent (acrylic) windows need Windows 11 22H2 (build 22621) or newer. */
function materialSupported() {
  if (SCREENSHOT || process.platform !== 'win32') return false;
  const build = Number(String(process.getSystemVersion()).split('.')[2] || 0);
  return build >= 22621;
}

/* ---------- window state ---------- */

function statePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  const fallback = { width: 1180, height: 760 };
  if (SCREENSHOT) return fallback;
  try {
    const s = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    const bounds = { x: s.x, y: s.y, width: Math.max(820, s.width | 0), height: Math.max(520, s.height | 0) };
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return bounds.x < a.x + a.width - 100 && bounds.x + bounds.width > a.x + 100 && bounds.y >= a.y - 10 && bounds.y < a.y + a.height - 100;
    });
    return visible ? Object.assign(bounds, { maximized: !!s.maximized }) : fallback;
  } catch {
    return fallback;
  }
}

function saveWindowState() {
  if (!win || win.isDestroyed() || SCREENSHOT) return;
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(statePath(), JSON.stringify(Object.assign({}, b, { maximized: win.isMaximized() })));
  } catch {
    /* not important */
  }
}

/* ---------- window ---------- */

function createWindow({ startHidden }) {
  const state = loadWindowState();
  const material = materialSupported();
  win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 820,
    minHeight: 520,
    show: false,
    title: 'Prompt Vault',
    icon: ICON,
    titleBarStyle: 'hidden',
    backgroundColor: material ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#ffffff',
    backgroundMaterial: material ? 'acrylic' : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  win.setMenu(null);
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));

  // 'ready-to-show' doesn't always fire for translucent (acrylic) windows,
  // so the window is also revealed once the page has loaded.
  let revealed = false;
  const reveal = () => {
    if (revealed || !win || win.isDestroyed()) return;
    revealed = true;
    if (state.maximized) win.maximize();
    if (!startHidden) win.show();
  };
  win.once('ready-to-show', reveal);
  win.webContents.once('did-finish-load', () => setTimeout(reveal, 120));

  // Never navigate away from the app or open new windows.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // Right-click menu for text fields: spelling suggestions, cut, copy, paste.
  win.webContents.on('context-menu', (_e, params) => {
    if (!params.isEditable) return;
    const items = [];
    (params.dictionarySuggestions || []).slice(0, 5).forEach((word) =>
      items.push({ label: word, click: () => win.webContents.replaceMisspelling(word) })
    );
    if (params.misspelledWord) {
      items.push({
        label: 'Add to Dictionary',
        click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord)
      });
    }
    if (items.length) items.push({ type: 'separator' });
    items.push(
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut', enabled: params.editFlags.canCut },
      { role: 'copy', enabled: params.editFlags.canCopy },
      { role: 'paste', enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { role: 'selectAll' }
    );
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  win.on('focus', () => win.webContents.send('window-focus', true));
  win.on('blur', () => win.webContents.send('window-focus', false));

  win.on('close', (e) => {
    saveWindowState();
    if (!quitting && settings.closeToTray && tray) {
      e.preventDefault();
      win.hide();
      showTrayHintOnce();
    }
  });
  win.on('closed', () => {
    win = null;
  });

  if (SCREENSHOT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(SCREENSHOT, image.toPNG());
        quitting = true;
        app.quit();
      }, 2500);
    });
  }
}

function showWindow() {
  if (!win) createWindow({ startHidden: false });
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function toggleWindow() {
  if (win && win.isVisible() && win.isFocused()) {
    win.hide();
    return;
  }
  showWindow();
  win.webContents.send('focus-search');
}

function showTrayHintOnce() {
  const flag = path.join(app.getPath('userData'), '.tray-hint-shown');
  if (fs.existsSync(flag) || !tray) return;
  try {
    fs.writeFileSync(flag, '1');
    tray.displayBalloon({
      iconType: 'info',
      title: 'Prompt Vault is still running',
      content: 'It lives in the system tray. Press Ctrl+Shift+Space to open it, or right-click the tray icon to quit.'
    });
  } catch {
    /* balloons are optional */
  }
}

/* ---------- tray ---------- */

function createTray() {
  const image = nativeImage.createFromPath(fs.existsSync(TRAY_ICON) ? TRAY_ICON : ICON);
  tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 16, height: 16, quality: 'best' }));
  tray.setToolTip('Prompt Vault');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Prompt Vault', click: showWindow },
      {
        label: 'New Prompt',
        click: () => {
          showWindow();
          win.webContents.send('new-prompt');
        }
      },
      { type: 'separator' },
      {
        label: 'Quit Prompt Vault',
        click: () => {
          quitting = true;
          app.quit();
        }
      }
    ])
  );
  tray.on('click', showWindow);
}

/* ---------- settings ---------- */

function registerHotkey(accelerator) {
  globalShortcut.unregisterAll();
  if (!accelerator || SCREENSHOT) return true;
  try {
    return globalShortcut.register(accelerator, toggleWindow);
  } catch {
    return false;
  }
}

function applySettings(next) {
  const s = next && typeof next === 'object' ? next : {};
  settings = {
    theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : 'system',
    hotkey: typeof s.hotkey === 'string' ? s.hotkey : DEFAULT_HOTKEY,
    closeToTray: s.closeToTray !== false,
    launchAtLogin: !!s.launchAtLogin
  };
  nativeTheme.themeSource = SCREENSHOT && process.env.PV_THEME ? process.env.PV_THEME : settings.theme;
  const hotkeyOk = registerHotkey(settings.hotkey);
  if (app.isPackaged && !SCREENSHOT && !process.env.PORTABLE_EXECUTABLE_FILE) {
    app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin, args: ['--hidden'] });
  }
  return { hotkeyOk };
}

/* ---------- IPC ---------- */

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    materialSupported: materialSupported(),
    platform: process.platform,
    portable: !!process.env.PORTABLE_EXECUTABLE_FILE,
    screenshot: !!SCREENSHOT,
    dataPath: store.file
  }));

  ipcMain.handle('data:load', () => store.load());
  ipcMain.handle('data:save', (_e, data) => store.save(data));
  ipcMain.on('data:save-sync', (e, data) => {
    try {
      e.returnValue = store.save(data);
    } catch {
      e.returnValue = false;
    }
  });

  ipcMain.handle('clipboard:write', (_e, text) => {
    clipboard.writeText(String(text));
    return true;
  });

  ipcMain.handle('settings:apply', (_e, s) => applySettings(s));

  ipcMain.handle('data:export', async (_e, data) => {
    const stamp = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export Library',
      defaultPath: path.join(app.getPath('documents'), `prompt-vault-${stamp}.json`),
      filters: [{ name: 'Prompt Vault Library', extensions: ['json'] }]
    });
    if (canceled || !filePath) return false;
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  });

  // Saves one prompt as a Markdown file. The renderer builds the text; this only picks the place.
  ipcMain.handle('prompt:export-md', async (_e, fileName, text) => {
    if (typeof fileName !== 'string' || typeof text !== 'string') return { ok: false, error: 'Nothing to export.' };
    const safeName = path.basename(fileName) || 'Prompt.md';
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export as Markdown',
      defaultPath: path.join(lastMarkdownDir || app.getPath('documents'), safeName),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (canceled || !filePath) return null;
    // A title like "v1.2 notes" looks like it has an extension, so only these count as one.
    const ext = path.extname(filePath).toLowerCase();
    const target = ext === '.md' || ext === '.markdown' || ext === '.txt' ? filePath : filePath + '.md';
    try {
      fs.writeFileSync(target, text, 'utf8');
    } catch (err) {
      return { ok: false, error: err.message };
    }
    lastMarkdownDir = path.dirname(target);
    return { ok: true, name: path.basename(target) };
  });

  ipcMain.handle('data:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Import Prompts',
      properties: ['openFile'],
      filters: [{ name: 'Prompt Vault Library', extensions: ['json'] }]
    });
    if (canceled || !filePaths || !filePaths[0]) return null;
    try {
      return { ok: true, data: JSON.parse(fs.readFileSync(filePaths[0], 'utf8')) };
    } catch (err) {
      return { ok: false, error: 'That file isn’t a valid Prompt Vault library (' + err.message + ').' };
    }
  });

  ipcMain.handle('data:open-folder', () => shell.openPath(app.getPath('userData')));

  ipcMain.on('win:minimize', () => win && win.minimize());
  ipcMain.on('win:toggle-maximize', () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on('win:close', () => win && win.close());
}

/* ---------- lifecycle ---------- */

if (!SCREENSHOT && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.setAppUserModelId('com.promptvault.app');

  app.whenReady().then(() => {
    store = new Store(app.getPath('userData'));
    const saved = store.load();
    applySettings(saved && saved.settings);
    registerIpc();
    if (!SCREENSHOT) createTray();
    createWindow({ startHidden: process.argv.includes('--hidden') });
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());

  app.on('window-all-closed', () => {
    app.quit();
  });
}
