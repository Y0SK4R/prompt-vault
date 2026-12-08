// Captures README screenshots of the real app in light and dark mode.
// Run with: npm run screenshot
'use strict';

const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const electron = require('electron'); // path to the Electron binary when required from Node

const root = path.join(__dirname, '..');
const out = path.join(root, 'docs');
fs.mkdirSync(out, { recursive: true });

for (const theme of ['light', 'dark']) {
  const file = path.join(out, `screenshot-${theme}.png`);
  const r = spawnSync(electron, [root], {
    env: Object.assign({}, process.env, { PV_SCREENSHOT: file, PV_THEME: theme }),
    stdio: 'inherit'
  });
  if (r.status !== 0 || !fs.existsSync(file)) {
    console.error(`Failed to capture ${theme} screenshot`);
    process.exit(1);
  }
  console.log('Saved', path.relative(root, file));
}
