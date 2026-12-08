// Renders assets/icon.svg to the PNG files the app and installer use.
// Run with: npm run icon   (uses Electron's built-in Chromium, no extra tools needed)
'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const assets = path.join(__dirname, '..', 'assets');

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const svg = fs
    .readFileSync(path.join(assets, 'icon.svg'), 'utf8')
    .replace('width="1024" height="1024"', 'width="512" height="512" style="display:block"');
  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true }
  });
  win.webContents.setFrameRate(1);
  const html = `<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 800));
  const shot = await win.webContents.capturePage();
  const size = shot.getSize();
  if (Math.abs(size.width - size.height) > 1) throw new Error('Icon capture is not square: ' + JSON.stringify(size));
  const full = shot.resize({ width: 512, height: 512, quality: 'best' });

  fs.writeFileSync(path.join(assets, 'icon.png'), full.toPNG());
  fs.writeFileSync(path.join(assets, 'tray.png'), full.resize({ width: 32, height: 32, quality: 'best' }).toPNG());
  console.log('Wrote assets/icon.png (512) and assets/tray.png (32) from a', size, 'capture');
  app.quit();
});
