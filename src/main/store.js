'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Stores the library as JSON in the user's app-data folder.
 * Writes are atomic (temp file + rename) and the previous good copy is kept as a .bak.
 * A file that can't be read is set aside (never overwritten) so nothing is lost.
 */
class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'library.json');
    this.backup = this.file + '.bak';
    this.tmp = this.file + '.tmp';
  }

  static isValid(data) {
    return !!data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.prompts);
  }

  readFile(file) {
    if (!fs.existsSync(file)) return { exists: false, data: null };
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { exists: true, data: Store.isValid(data) ? data : null };
    } catch {
      return { exists: true, data: null };
    }
  }

  setAside(file) {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      fs.renameSync(file, path.join(this.dir, `library.unreadable-${stamp}.json`));
    } catch {
      /* leave it where it is */
    }
  }

  /** Returns the saved library, or null when there is none yet. */
  load() {
    const main = this.readFile(this.file);
    if (main.data) return main.data;
    if (main.exists) this.setAside(this.file);
    const bak = this.readFile(this.backup);
    if (bak.data) return bak.data;
    return null;
  }

  save(data) {
    if (!Store.isValid(data)) throw new Error('Refusing to save an invalid library');
    fs.mkdirSync(this.dir, { recursive: true });
    const json = JSON.stringify(data, null, 2);
    fs.writeFileSync(this.tmp, json, 'utf8');
    if (fs.existsSync(this.file)) {
      try {
        fs.copyFileSync(this.file, this.backup);
      } catch {
        /* backup is best effort */
      }
    }
    try {
      fs.renameSync(this.tmp, this.file);
    } catch {
      // Rename can fail if another program briefly locks the file; write directly instead.
      fs.writeFileSync(this.file, json, 'utf8');
      try {
        fs.unlinkSync(this.tmp);
      } catch {
        /* ignore */
      }
    }
    return true;
  }
}

module.exports = Store;
