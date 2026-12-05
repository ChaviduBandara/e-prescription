// Phase 8c: whatever stops the desktop app from starting, it shows the error
// window (what went wrong, that the prescriptions are not lost, Try again /
// Quit). First-run setup appears only when there is truly no settings file,
// never after a failed start, so the saved PINs are never replaced.
'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect, PINS, windowMatching, clickTray, stopApp, loginCookie, windowUrls } = require('./fixtures');
const { openDb } = require('../../src/db');
const { fingerprint } = require('../../electron/migrate-data');

const health = (base) => fetch(`${base}/health`).then((res) => res.status, () => 'unreachable');
const phase = (app) => app.evaluate(() => globalThis.__ePrescriptionTest.phase());

// The error window is closed, then the pharmacist tries the tray: it comes
// back, and first-run setup never opens.
async function trayShowsErrorNotSetup(app) {
  await app.evaluate(() => globalThis.__ePrescriptionTest.uiWindow('error').close());
  await expect.poll(() => windowUrls(app).some((u) => u.endsWith('error.html'))).toBe(false);
  for (const item of ['open', 'settings']) {
    await clickTray(app, item);
    await windowMatching(app, /error\.html/);
  }
  expect(windowUrls(app).filter((u) => /setup\.html/.test(u))).toEqual([]);
  expect(await phase(app)).toBe('error');
}

// A clinic that has run the app before: set up, then quit.
async function installedBefore(desktop) {
  const app = await desktop.launch();
  await desktop.setUp(app);
  await stopApp(app);
}

test('a data-folder move that fails: the error window, the prescriptions untouched, never setup; Try again moves it', async ({ desktop }) => {
  await installedBefore(desktop);
  // The data folder is still in the old roaming place, with an open session.
  const oldData = path.join(desktop.userData, 'data');
  fs.renameSync(desktop.dataDir, oldData);
  const db = openDb(oldData);
  db.prepare("INSERT INTO sessions (started_at, status) VALUES ('2026-12-01T09:00:00.000Z', 'open')").run();
  db.close();
  const before = fingerprint(oldData);
  const settingsBefore = fs.readFileSync(desktop.settingsFile, 'utf8');
  // While this file exists a file in the folder is "locked" (test hook).
  const locked = path.join(desktop.root, 'locked');
  fs.writeFileSync(locked, '');

  const app = await desktop.launch({ E_PRESCRIPTION_TEST_FAIL_MOVE: locked });
  const errorWindow = await windowMatching(app, /error\.html/);
  await expect(errorWindow.locator('#error-text')).toContainText('could not move its data folder');
  await expect(errorWindow.locator('#error-text')).toContainText('EBUSY: resource busy or locked');
  await expect(errorWindow.locator('#error-safe')).toContainText(`Your prescriptions are not lost: they are still in ${oldData}`);
  await expect(errorWindow.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(errorWindow.getByRole('button', { name: 'Quit' })).toBeVisible();
  // No server on an empty folder; the old folder exactly as it was.
  expect(await health(desktop.base)).toBe('unreachable');
  expect(fs.existsSync(path.join(desktop.dataDir, 'e-prescription.db'))).toBe(false);
  expect(fingerprint(oldData)).toEqual(before);

  await trayShowsErrorNotSetup(app);
  expect(fs.readFileSync(desktop.settingsFile, 'utf8')).toBe(settingsBefore);

  // The lock is gone: Try again moves the folder and runs on the same data.
  fs.rmSync(locked);
  const again = await windowMatching(app, /error\.html/);
  await again.getByRole('button', { name: 'Try again' }).click();
  await windowMatching(app, /\/pharmacy\/$/);
  expect(await health(desktop.base)).toBe(200);
  expect(fs.existsSync(oldData)).toBe(false);
  const { cookie } = await loginCookie(desktop.base, 'pharmacy', PINS.pharmacy);
  const current = await (await fetch(`${desktop.base}/api/session/current`, { headers: { cookie } })).json();
  expect(current.session.startedAt).toBe('2026-12-01T09:00:00.000Z');
  expect(await phase(app)).toBe('running');
});

test('a server that cannot start (damaged database): the error window, never setup; Try again works once repaired', async ({ desktop }) => {
  await installedBefore(desktop);
  const dbFile = path.join(desktop.dataDir, 'e-prescription.db');
  const good = fs.readFileSync(dbFile);
  fs.writeFileSync(dbFile, 'this is not a database, as if the disk were damaged');
  const settingsBefore = fs.readFileSync(desktop.settingsFile, 'utf8');

  const app = await desktop.launch();
  const errorWindow = await windowMatching(app, /error\.html/);
  await expect(errorWindow.locator('#error-text')).toContainText('The e-Prescription server could not start');
  await expect(errorWindow.locator('#error-text')).toContainText('not a database');
  await expect(errorWindow.locator('#error-safe')).toContainText(`Your prescriptions are not lost: nothing was deleted, and they are in ${desktop.dataDir}`);
  expect(await health(desktop.base)).toBe('unreachable');

  await trayShowsErrorNotSetup(app);
  expect(fs.readFileSync(desktop.settingsFile, 'utf8')).toBe(settingsBefore);

  // Repaired (e.g. restored from a backup): Try again starts the server.
  fs.writeFileSync(dbFile, good);
  const again = await windowMatching(app, /error\.html/);
  await again.getByRole('button', { name: 'Try again' }).click();
  await windowMatching(app, /\/pharmacy\/$/);
  expect(await health(desktop.base)).toBe(200);
});

test('an unreadable settings file: the error window, never setup, and the file is never replaced', async ({ desktop }) => {
  fs.mkdirSync(desktop.userData, { recursive: true });
  fs.writeFileSync(desktop.settingsFile, '{ damaged');

  const app = await desktop.launch();
  const errorWindow = await windowMatching(app, /error\.html/);
  await expect(errorWindow.locator('#error-text')).toContainText('The settings file could not be read');
  await expect(errorWindow.locator('#error-safe')).toContainText('Do not set the app up again');

  // Even a direct setup call (as the setup page makes) is refused.
  const saved = await errorWindow.evaluate(() =>
    window.ePrescription.saveSetup({
      doctorPin: '2468',
      doctorPinAgain: '2468',
      pharmacyPin: '1357',
      pharmacyPinAgain: '1357',
      clinicName: 'Test Clinic',
      archiveDir: '/tmp'
    })
  );
  expect(saved.ok).toBe(false);
  expect(saved.problems).toEqual(['Setup is already done. Use Settings in the tray menu.']);

  await trayShowsErrorNotSetup(app);
  expect(fs.readFileSync(desktop.settingsFile, 'utf8')).toBe('{ damaged');
});
