'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Store = require('../src/main/store.js');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pv-store-'));
}

test('load returns null when nothing has been saved', () => {
  assert.equal(new Store(tmpDir()).load(), null);
});

test('save then load round-trips and keeps a backup of the previous version', () => {
  const dir = tmpDir();
  const s = new Store(dir);
  s.save({ prompts: [{ id: '1' }] });
  s.save({ prompts: [{ id: '2' }] });
  assert.deepEqual(s.load(), { prompts: [{ id: '2' }] });
  assert.deepEqual(JSON.parse(fs.readFileSync(s.backup, 'utf8')), { prompts: [{ id: '1' }] });
  assert.equal(fs.existsSync(s.tmp), false);
});

test('save refuses invalid data', () => {
  const s = new Store(tmpDir());
  assert.throws(() => s.save(null));
  assert.throws(() => s.save({ prompts: 'x' }));
  assert.throws(() => s.save([]));
});

test('a corrupt file is set aside, never deleted, and the backup is used', () => {
  const dir = tmpDir();
  const s = new Store(dir);
  s.save({ prompts: [{ id: 'good' }] });
  s.save({ prompts: [{ id: 'newer' }] });
  fs.writeFileSync(s.file, '{ this is not json');
  assert.deepEqual(s.load(), { prompts: [{ id: 'good' }] });
  const aside = fs.readdirSync(dir).filter((f) => f.startsWith('library.unreadable-'));
  assert.equal(aside.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, aside[0]), 'utf8'), '{ this is not json');
});

test('a file with the wrong shape counts as unreadable', () => {
  const dir = tmpDir();
  const s = new Store(dir);
  fs.writeFileSync(s.file, JSON.stringify({ hello: 'world' }));
  assert.equal(s.load(), null);
  assert.equal(fs.existsSync(s.file), false);
});
