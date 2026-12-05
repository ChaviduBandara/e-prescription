// Fixtures for the desktop app tests: each test gets its own temp folder
// (the app's user-data folder, so never the real %APPDATA%) and a free
// port, and every app it launched is shut down and the folder removed.
'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const base = require('@playwright/test');

const { expect, _electron } = base;
const APP_DIR = path.join(__dirname, '..', '..');
// Fake PINs for tests only.
const PINS = { doctor: '2468', pharmacy: '1357' };

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

// Resolves with the exit code, or null if it is still running after `ms`.
function waitForExit(child, ms = 15_000) {
  if (child.exitCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

// The app's window whose URL matches `pattern` (windows open in any order:
// a local page can finish loading before the pharmacy page does).
async function windowMatching(app, pattern, ms = 15_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const found = app.windows().find((w) => pattern.test(w.url()));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no window matching ${pattern}; open: ${app.windows().map((w) => w.url()).join(', ')}`);
}
const PHARMACY_OR_ERROR = /\/pharmacy\/$|error\.html/;

// The pharmacy window as the app sees it: outer bounds (title bar included),
// content bounds, the bounds it returns to when not maximized, and state.
const windowInfo = (app) =>
  app.evaluate(() => {
    const win = globalThis.__ePrescriptionTest.pharmacyWindow();
    return {
      bounds: win.getBounds(),
      content: win.getContentBounds(),
      normal: win.getNormalBounds(),
      maximized: win.isMaximized(),
      visible: win.isVisible()
    };
  });

// The primary screen without the taskbar (or the macOS menu bar and Dock).
const workArea = (app) => app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);

const insideArea = (b, area) =>
  b.x >= area.x && b.y >= area.y && b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height;

// The URLs of every open window, e.g. to check that setup.html is not one.
const windowUrls = (app) => app.windows().map((w) => w.url());

// Clicks a tray menu item by id (open, connect, settings, quit) through the
// app's test hooks (electron/main.js, only with E_PRESCRIPTION_TEST=1).
const clickTray = (app, id) =>
  app.evaluate((_electron, itemId) => globalThis.__ePrescriptionTest.menu().getMenuItemById(itemId).click(), id);

// Shuts the app down the way Quit does (without the question) and waits.
async function stopApp(app) {
  let child;
  try {
    child = app.process();
  } catch {
    return; // Playwright already saw it exit
  }
  if (child.exitCode !== null) return;
  app.evaluate(() => globalThis.__ePrescriptionTest.shutdown()).catch(() => {});
  if ((await waitForExit(child)) === null) child.kill();
}

const test = base.test.extend({
  desktop: async ({}, use) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e-prescription-app-'));
    const userData = path.join(root, 'user'); // stands in for %APPDATA%\e-Prescription
    const localData = path.join(root, 'local'); // stands in for %LOCALAPPDATA%\e-Prescription
    const drive = path.join(root, 'My Drive'); // stands in for Google Drive's folder
    fs.mkdirSync(drive);
    const port = await freePort();
    const launched = [];
    const env = {
      ...process.env,
      E_PRESCRIPTION_USER_DATA: userData,
      E_PRESCRIPTION_LOCAL_DATA: localData,
      E_PRESCRIPTION_PORT: String(port),
      E_PRESCRIPTION_TEST: '1'
    };
    delete env.ELECTRON_RUN_AS_NODE;

    const desktop = {
      root,
      userData,
      localData,
      dataDir: path.join(localData, 'data'),
      settingsFile: path.join(userData, 'settings.json'),
      archiveDir: path.join(drive, 'e-Prescription'),
      port,
      base: `http://localhost:${port}`,
      env,
      async launch(extraEnv = {}) {
        const app = await _electron.launch({ args: [APP_DIR], cwd: APP_DIR, env: { ...env, ...extraEnv } });
        launched.push(app);
        return app;
      },
      // Fills in first-run setup; resolves with the pharmacy window (or the
      // error window if the server could not start) once it is on screen.
      // The page loads before the app shows the window ('ready-to-show'), so
      // a test that hid or closed it any earlier would have the app show it
      // again a moment later (a flaky failure seen under heavy CPU load).
      async setUp(app, { doctor = PINS.doctor, pharmacy = PINS.pharmacy } = {}) {
        const setup = await app.firstWindow();
        await fillSetup(setup, { doctor, pharmacy, archiveDir: desktop.archiveDir });
        await setup.locator('#setup-save').click();
        const page = await windowMatching(app, PHARMACY_OR_ERROR);
        if (/\/pharmacy\/$/.test(page.url())) {
          await expect.poll(() => app.evaluate(() => globalThis.__ePrescriptionTest.pharmacyWindow().isVisible())).toBe(true);
        }
        return page;
      }
    };

    await use(desktop);
    for (const app of launched) await stopApp(app);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

async function fillSetup(page, { doctor, doctorAgain = doctor, pharmacy, pharmacyAgain = pharmacy, archiveDir }) {
  await page.locator('#setup-doctor-pin').fill(doctor);
  await page.locator('#setup-doctor-pin-again').fill(doctorAgain);
  await page.locator('#setup-pharmacy-pin').fill(pharmacy);
  await page.locator('#setup-pharmacy-pin-again').fill(pharmacyAgain);
  await page.locator('#setup-archive-dir').fill(archiveDir);
}

// Enters a PIN on the existing PIN screen (public/shared/auth.js).
async function unlockScreen(page, pin) {
  await page.locator('.pin__input').fill(pin);
  await page.getByRole('button', { name: 'Unlock' }).click();
}

// POST /api/auth/login from the test runner -> "name=value" cookie or null.
async function loginCookie(base, role, pin) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, pin })
  });
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, cookie: setCookie && setCookie.split(';')[0] };
}

module.exports = {
  test,
  expect,
  PINS,
  APP_DIR,
  windowMatching,
  clickTray,
  stopApp,
  waitForExit,
  freePort,
  fillSetup,
  unlockScreen,
  loginCookie,
  windowInfo,
  workArea,
  insideArea,
  windowUrls
};
