// Moving the data folder out of the roaming profile (electron/migrate-data.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { migrateDataDir, fingerprint } = require('../../electron/migrate-data');
const { openDb } = require('../../src/db');
const { tempDir, makePng } = require('../helpers');

// A data folder like the app's: database (closed), an image, the secret.
function makeOldData(dir) {
  const db = openDb(dir);
  db.prepare("INSERT INTO sessions (started_at, status) VALUES ('2026-01-01T09:00:00.000Z', 'closed')").run();
  db.close();
  fs.mkdirSync(path.join(dir, 'images'));
  fs.writeFileSync(path.join(dir, 'images', 'RX-20260101-0001.png'), makePng());
  fs.writeFileSync(path.join(dir, 'session-secret'), 'a'.repeat(64));
  return fingerprint(dir);
}

test('moves the data folder, verified, then removes the old one', (t) => {
  const root = tempDir(t);
  const from = path.join(root, 'roaming', 'data');
  const to = path.join(root, 'local', 'data');
  const before = makeOldData(from);
  assert.deepEqual(migrateDataDir({ from, to }), { moved: true, failed: false, reason: 'moved' });
  assert.deepEqual(fingerprint(to), before, 'every file, byte for byte');
  assert.equal(fs.existsSync(from), false);
  assert.equal(fs.existsSync(`${to}.moving`), false);
  // The moved database opens and holds the session.
  const db = openDb(to);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 1);
  db.close();
  // A second start has nothing to do, and that is not a failure.
  assert.deepEqual(migrateDataDir({ from, to }), { moved: false, failed: false, reason: 'nothing to move' });
});

test('a copy that does not match leaves the old folder untouched and nothing new', (t) => {
  const root = tempDir(t);
  const from = path.join(root, 'roaming', 'data');
  const to = path.join(root, 'local', 'data');
  const before = makeOldData(from);
  const badCopy = (src, dest) => {
    fs.cpSync(src, dest, { recursive: true });
    fs.appendFileSync(path.join(dest, 'images', 'RX-20260101-0001.png'), 'x'); // a corrupted file
  };
  const result = migrateDataDir({ from, to, copy: badCopy });
  assert.equal(result.moved, false);
  assert.equal(result.failed, true, 'the app must not start on an empty folder');
  assert.match(result.reason, /does not match/);
  assert.deepEqual(fingerprint(from), before);
  assert.equal(fs.existsSync(to), false);
  assert.equal(fs.existsSync(`${to}.moving`), false);
});

test('a copy that fails half-way leaves the old folder untouched', (t) => {
  const root = tempDir(t);
  const from = path.join(root, 'roaming', 'data');
  const to = path.join(root, 'local', 'data');
  const before = makeOldData(from);
  const failingCopy = (src, dest) => {
    fs.mkdirSync(dest, { recursive: true });
    throw new Error('disk full');
  };
  assert.deepEqual(migrateDataDir({ from, to, copy: failingCopy }), { moved: false, failed: true, reason: 'disk full' });
  assert.deepEqual(fingerprint(from), before);
  assert.equal(fs.existsSync(to), false);
});

test('when both folders hold data, nothing is moved or removed', (t) => {
  const root = tempDir(t);
  const from = path.join(root, 'roaming', 'data');
  const to = path.join(root, 'local', 'data');
  const oldFiles = makeOldData(from);
  const newFiles = makeOldData(to);
  assert.deepEqual(migrateDataDir({ from, to }), { moved: false, failed: false, reason: 'both exist' });
  assert.deepEqual(fingerprint(from), oldFiles);
  assert.deepEqual(fingerprint(to), newFiles);
});

test('a folder that cannot be made for the new place is a failure, and nothing moves', (t) => {
  const root = tempDir(t);
  const from = path.join(root, 'roaming', 'data');
  const before = makeOldData(from);
  fs.writeFileSync(path.join(root, 'local'), 'a file where the local folder should be');
  const result = migrateDataDir({ from, to: path.join(root, 'local', 'data') });
  assert.equal(result.moved, false);
  assert.equal(result.failed, true);
  assert.match(result.reason, /EEXIST|ENOTDIR/);
  assert.deepEqual(fingerprint(from), before);
});

test('the old folder locked after a verified move: the move still counts and nothing is lost', (t) => {
  const root = tempDir(t);
  const from = path.join(root, 'roaming', 'data');
  const to = path.join(root, 'local', 'data');
  const before = makeOldData(from);
  const locked = () => {
    throw new Error('EBUSY: resource busy or locked');
  };
  const warn = t.mock.method(console, 'warn', () => {});
  assert.deepEqual(migrateDataDir({ from, to, remove: locked }), {
    moved: true,
    failed: false,
    reason: 'moved',
    leftover: 'EBUSY: resource busy or locked'
  });
  assert.deepEqual(fingerprint(to), before, 'the moved copy is complete');
  assert.deepEqual(fingerprint(from), before, 'the old folder is still there too');
  assert.match(warn.mock.calls[0].arguments[0], /could not be removed/);
  // Next start: both exist, the new one is used, nothing is touched.
  assert.deepEqual(migrateDataDir({ from, to }), { moved: false, failed: false, reason: 'both exist' });
});
