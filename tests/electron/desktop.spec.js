// Phase 8b, Part A: the desktop app for the pharmacy PC (electron/).
// Each test runs the real app in a temp user-data folder on a free port.
'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('@playwright/test');
const { io } = require('socket.io-client');
const { test, expect, PINS, APP_DIR, windowMatching, clickTray, waitForExit, fillSetup, unlockScreen, loginCookie, windowInfo, workArea, insideArea } = require('./fixtures');
const { start: startServer } = require('../../server');
const { nodeVersionProblem } = require('../../src/node-version');
const { version } = require('../../package.json');

const isVisible = (app) => app.evaluate(() => globalThis.__ePrescriptionTest.pharmacyWindow().isVisible());
const isBlocking = (app) => app.evaluate(() => globalThis.__ePrescriptionTest.power.isBlocking());
const health = (base) => fetch(`${base}/health`).then((res) => res.status, () => 'unreachable');

// The app answers its own Quit question with `response` (0 Keep running, 1 Quit)
// and records what it asked.
function answerQuit(app, response) {
  return app.evaluate(({ dialog }, answer) => {
    globalThis.__asked = [];
    dialog.showMessageBox = async (...args) => {
      globalThis.__asked.push(args[args.length - 1]);
      return { response: answer };
    };
  }, response);
}

function portIsFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(port, () => s.close(() => resolve(true)));
  });
}

test('first-run setup refuses unsafe PINs, then stores them encrypted and opens the pharmacy screen', async ({ desktop }) => {
  const app = await desktop.launch();
  const setup = await app.firstWindow();
  await expect(setup).toHaveTitle('e-Prescription setup');
  const problems = setup.locator('#setup-problems');
  const tryWith = async (pins, message) => {
    await fillSetup(setup, { ...pins, archiveDir: desktop.archiveDir });
    await setup.locator('#setup-save').click();
    await expect(problems).toContainText(message);
  };

  await tryWith({ doctor: '12', pharmacy: PINS.pharmacy }, 'The doctor PIN must be 4 to 32 characters.');
  await tryWith({ doctor: PINS.doctor, doctorAgain: '2469', pharmacy: PINS.pharmacy }, 'The two doctor PINs you typed are different.');
  await tryWith({ doctor: PINS.pharmacy, pharmacy: PINS.pharmacy }, 'The doctor PIN and the pharmacy PIN must be different.');
  await tryWith({ doctor: PINS.doctor, pharmacy: '' }, 'The pharmacy PIN is not set.');
  expect(fs.existsSync(desktop.settingsFile), 'nothing saved while refused').toBe(false);

  await fillSetup(setup, { doctor: PINS.doctor, pharmacy: PINS.pharmacy, archiveDir: desktop.archiveDir });
  await setup.locator('#setup-save').click();
  const pharmacy = await windowMatching(app, /\/pharmacy\/$/);
  await expect(pharmacy).toHaveURL(`${desktop.base}/pharmacy/`);

  const stored = fs.readFileSync(desktop.settingsFile, 'utf8');
  expect(stored).not.toContain(PINS.doctor);
  expect(stored).not.toContain(PINS.pharmacy);
  const json = JSON.parse(stored);
  expect(json.archiveDir).toBe(desktop.archiveDir);
  expect(json.doctorPin).toMatch(/^[A-Za-z0-9+/=]{20,}$/); // an encrypted blob
  // The data folder is in the local (non-roaming) app-data folder; only
  // settings.json is in the roaming one.
  expect(fs.existsSync(path.join(desktop.dataDir, 'e-prescription.db'))).toBe(true);
  expect(fs.readdirSync(desktop.userData)).not.toContain('data');
  expect(await health(desktop.base)).toBe(200);
});

test('the pharmacy screen runs in the app window, locked to this app', async ({ desktop }) => {
  const app = await desktop.launch();
  const pharmacy = await desktop.setUp(app);
  await expect(pharmacy).toHaveTitle('e-Prescription — Pharmacy');
  // Maximized, inside the screen's work area: the taskbar never covers the
  // status line, whatever the screen size (e.g. a 1366x768 PC).
  await expect.poll(() => windowInfo(app).then((w) => w.maximized)).toBe(true);
  const area = await workArea(app);
  expect(insideArea((await windowInfo(app)).content, area), JSON.stringify(area)).toBe(true);
  // The existing PIN screen, then the existing pharmacy screen.
  await unlockScreen(pharmacy, PINS.pharmacy);
  await expect(pharmacy.getByRole('button', { name: 'Start receiving' })).toBeVisible();
  await expect(pharmacy.locator('#health-line')).toContainText('database OK');
  const line = await pharmacy.locator('#health-line').boundingBox();
  expect(line.y + line.height).toBeLessThanOrEqual(await pharmacy.evaluate(() => innerHeight));
  // The version the app and /health show is package.json's (1.0.0 for the trial).
  expect((await (await fetch(`${desktop.base}/health`)).json()).version).toBe(version);
  // Electron's own Node.js is new enough for the server (src/node-version.js).
  expect(nodeVersionProblem(await app.evaluate(() => process.versions.node))).toBe(null);

  // No Node.js and no app API in the server's pages.
  expect(await pharmacy.evaluate(() => [typeof require, typeof process, typeof window.ePrescription])).toEqual([
    'undefined',
    'undefined',
    'undefined'
  ]);
  // No other site, and no new windows.
  await pharmacy.evaluate(() => {
    location.href = 'https://example.com/';
  });
  await pharmacy.waitForTimeout(500);
  expect(await pharmacy.evaluate(() => location.href)).toBe(`${desktop.base}/pharmacy/`);
  const windows = app.windows().length;
  expect(await pharmacy.evaluate((base) => window.open(`${base}/doctor/`) === null, desktop.base)).toBe(true);
  await pharmacy.waitForTimeout(300);
  expect(app.windows()).toHaveLength(windows);
});

test("closing the window keeps the server running; a clinic session keeps the PC awake", async ({ desktop }) => {
  const app = await desktop.launch();
  const pharmacy = await desktop.setUp(app);
  await expect(pharmacy).toHaveURL(/\/pharmacy\/$/);
  await app.evaluate(() => globalThis.__ePrescriptionTest.pharmacyWindow().close());
  await expect.poll(() => isVisible(app)).toBe(false);
  expect(await health(desktop.base)).toBe(200);
  expect(await isBlocking(app)).toBe(false);

  // The doctor's tablet, played by a separate browser, still works.
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ baseURL: desktop.base, viewport: { width: 1024, height: 1366 } });
    const doctor = await context.newPage();
    expect((await doctor.request.post('/api/auth/login', { data: { role: 'doctor', pin: PINS.doctor } })).status()).toBe(200);
    await doctor.goto('/doctor/');
    await expect(doctor.locator('#conn')).toHaveText('Connected');
    await doctor.getByRole('button', { name: 'Start Session' }).click();
    await expect(doctor.locator('#session')).toBeVisible();
  } finally {
    await browser.close();
  }
  await expect.poll(() => isBlocking(app)).toBe(true);

  // The pharmacist ends the session: the PC may sleep again.
  const { cookie } = await loginCookie(desktop.base, 'pharmacy', PINS.pharmacy);
  const current = await (await fetch(`${desktop.base}/api/session/current`, { headers: { cookie } })).json();
  const socket = io(desktop.base, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { role: 'pharmacy' }, extraHeaders: { cookie } });
  try {
    const ended = await new Promise((resolve) => socket.emit('session:end', { sessionId: current.session.id }, resolve));
    expect(ended.ok).toBe(true);
  } finally {
    socket.disconnect();
  }
  await expect.poll(() => isBlocking(app)).toBe(false);

  // Opening from the tray shows the same window again.
  await clickTray(app, 'open');
  await expect.poll(() => isVisible(app)).toBe(true);
});

test('Quit warns first; Keep running keeps the server, Quit stops it cleanly', async ({ desktop }) => {
  const app = await desktop.launch();
  await desktop.setUp(app);
  await expect.poll(() => health(desktop.base)).toBe(200);

  await answerQuit(app, 0);
  await clickTray(app, 'quit');
  await expect.poll(() => app.evaluate(() => globalThis.__asked.length)).toBe(1);
  const asked = await app.evaluate(() => globalThis.__asked[0]);
  expect(asked.detail).toBe("The doctor's iPad will not be able to send prescriptions until you start the app again.");
  expect(await health(desktop.base)).toBe(200);

  await answerQuit(app, 1);
  const exited = waitForExit(app.process());
  clickTray(app, 'quit').catch(() => {}); // the app exits during the call
  expect(await exited).toBe(0);
  expect(await portIsFree(desktop.port)).toBe(true);
  // The database was closed (its WAL folded in and removed).
  expect(fs.existsSync(path.join(desktop.dataDir, 'e-prescription.db-wal'))).toBe(false);
  expect(fs.readFileSync(path.join(desktop.localData, 'logs', 'app.log'), 'utf8')).toContain('Server shut down cleanly.');
});

test('only one copy runs: a second launch shows the first window and exits', async ({ desktop }) => {
  const app = await desktop.launch();
  const pharmacy = await desktop.setUp(app);
  await expect(pharmacy).toHaveURL(/\/pharmacy\/$/);
  await app.evaluate(() => globalThis.__ePrescriptionTest.pharmacyWindow().hide());
  await expect.poll(() => isVisible(app)).toBe(false);

  const second = spawn(require('electron'), [APP_DIR], { cwd: APP_DIR, env: desktop.env, stdio: 'ignore' });
  expect(await waitForExit(second)).toBe(0);
  await expect.poll(() => isVisible(app)).toBe(true);
  expect(await health(desktop.base)).toBe(200);
});

test('a port used by another program: a clear message, no server, Try again works', async ({ desktop }) => {
  // Reads (and ignores) what it is sent, so it notices when the app's
  // probe disconnects and can close later.
  const blocker = net.createServer((socket) => socket.on('error', () => {}).resume());
  await new Promise((resolve) => blocker.listen(desktop.port, resolve));
  const app = await desktop.launch();
  const errorWindow = await desktop.setUp(app);
  await expect(errorWindow.locator('#error-text')).toContainText(`Port ${desktop.port} is already used by another program`);
  await expect(errorWindow.locator('#app-version')).toHaveText(`e-Prescription ${version}`);
  expect(fs.existsSync(path.join(desktop.dataDir, 'e-prescription.db')), 'no database opened').toBe(false);

  await new Promise((resolve) => blocker.close(resolve));
  await errorWindow.getByRole('button', { name: 'Try again' }).click();
  await expect(await windowMatching(app, /\/pharmacy\/$/)).toHaveURL(`${desktop.base}/pharmacy/`);
});

test('a port used by the e-Prescription Windows service: says which to stop, runs no second server', async ({ desktop }) => {
  const serviceData = path.join(desktop.root, 'service-data');
  const service = await startServer({
    port: desktop.port,
    dataDir: serviceData,
    archiveDir: path.join(serviceData, 'archive'),
    pins: { doctor: '9999', pharmacy: '8888' }
  });
  try {
    const app = await desktop.launch();
    const errorWindow = await desktop.setUp(app);
    const text = errorWindow.locator('#error-text');
    await expect(text).toContainText('another e-Prescription server, probably the e-Prescription Windows service');
    await expect(text).toContainText('Stop-Service e-prescription');
    expect(fs.existsSync(path.join(desktop.dataDir, 'e-prescription.db'))).toBe(false);
  } finally {
    await service.close();
  }
});

test('Settings needs the pharmacy PIN; a new doctor PIN logs every screen out', async ({ desktop }) => {
  const app = await desktop.launch();
  const pharmacy = await desktop.setUp(app);
  await unlockScreen(pharmacy, PINS.pharmacy);
  await expect(pharmacy.getByRole('button', { name: 'Start receiving' })).toBeVisible();
  const oldDoctor = await loginCookie(desktop.base, 'doctor', PINS.doctor);
  expect(oldDoctor.status).toBe(200);

  await clickTray(app, 'settings');
  const settings = await windowMatching(app, /mode=settings/);
  await settings.locator('#unlock-pin').fill('0000');
  await settings.locator('#unlock-submit').click();
  await expect(settings.locator('#unlock-error')).toHaveText('Wrong pharmacy PIN.');
  await settings.locator('#unlock-pin').fill(PINS.pharmacy);
  await settings.locator('#unlock-submit').click();
  await expect(settings.locator('#settings-clinic-name')).toHaveValue('Channeling Center');
  await expect(settings.locator('#settings-archive-dir')).toHaveValue(desktop.archiveDir);
  // PINs are never shown back.
  await expect(settings.locator('#settings-doctor-pin')).toHaveValue('');
  await expect(settings.locator('#app-version')).toHaveText(`e-Prescription ${version}`);
  // The window fits above the taskbar (on a 1366x768 PC too); Save is
  // reached by scrolling, never off screen.
  const area = await workArea(app);
  const settingsBounds = await app.evaluate(() => globalThis.__ePrescriptionTest.uiWindow('settings').getBounds());
  expect(insideArea(settingsBounds, area), `${JSON.stringify(settingsBounds)} in ${JSON.stringify(area)}`).toBe(true);
  await settings.locator('#settings-save').scrollIntoViewIfNeeded();
  await expect(settings.locator('#settings-save')).toBeInViewport();

  await settings.locator('#settings-doctor-pin').fill('9753');
  await settings.locator('#settings-doctor-pin-again').fill('9752');
  await settings.locator('#settings-save').click();
  await expect(settings.locator('#settings-problems')).toContainText('The two doctor PINs you typed are different.');

  await settings.locator('#settings-doctor-pin-again').fill('9753');
  await settings.locator('#settings-save').click();
  await expect(settings.locator('#settings-done')).toContainText('every screen, including the iPad, must log in again');

  // Old logins no longer work, on both screens; the new PIN does.
  const current = await fetch(`${desktop.base}/api/session/current`, { headers: { cookie: oldDoctor.cookie } });
  expect(current.status).toBe(401);
  await expect(pharmacy.locator('.pin__input')).toBeVisible();
  expect((await loginCookie(desktop.base, 'doctor', PINS.doctor)).status).toBe(401);
  expect((await loginCookie(desktop.base, 'doctor', '9753')).status).toBe(200);
  expect(fs.readFileSync(desktop.settingsFile, 'utf8')).not.toContain('9753');
});
