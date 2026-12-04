// Phase 8b, Part B: connecting the doctor's iPad by QR code, doctor
// presence and the address-changed warning, backups, and moving the data
// folder out of the roaming profile.
'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');
const { io } = require('socket.io-client');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const { test, expect, PINS, windowMatching, clickTray, unlockScreen, loginCookie } = require('./fixtures');
const { openDb } = require('../../src/db');

const v4 = (address) => ({ address, family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: `${address}/24` });

// This PC's network adapters as the app sees them (os.networkInterfaces()).
const setInterfaces = (app, fake) => app.evaluate((_e, f) => globalThis.__ePrescriptionTest.setInterfaces(f), fake);

// Decodes the QR code as drawn on screen.
async function readQr(page) {
  const png = PNG.sync.read(await page.locator('#connect-qr').screenshot());
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return code && code.data;
}

async function doctorBrowser(base) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ baseURL: base, viewport: { width: 1024, height: 1366 } });
  const page = await context.newPage();
  expect((await page.request.post('/api/auth/login', { data: { role: 'doctor', pin: PINS.doctor } })).status()).toBe(200);
  return { browser, page };
}

const backupFolders = (archiveDir) => {
  const dir = path.join(archiveDir, 'backups');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /^data-\d{4}-\d{2}-\d{2}_\d{6}(_\d+)?$/.test(n)) : [];
};

test('the QR code holds only the doctor URL for the chosen LAN address; virtual adapters are skipped', async ({ desktop }) => {
  const app = await desktop.launch();
  await app.firstWindow();
  await setInterfaces(app, {
    'VMware Network Adapter VMnet1': [v4('192.168.144.1')],
    'vEthernet (WSL)': [v4('172.20.16.1')],
    'Wi-Fi': [v4('192.168.1.50')],
    Ethernet: [v4('10.0.0.7'), v4('169.254.3.4')]
  });
  await desktop.setUp(app);
  // The last step of first-run setup opens it.
  const connect = await windowMatching(app, /connect\.html/);
  await expect(connect.locator('#connect-url')).toHaveText(`http://192.168.1.50:${desktop.port}/doctor/`);

  const choices = connect.locator('input[name="address"]');
  await expect(choices).toHaveCount(2); // Wi-Fi and Ethernet; no VMware, WSL or link-local
  await expect(connect.locator('#connect-addresses')).not.toContainText('192.168.144.1');
  await expect(connect.locator('#connect-addresses')).not.toContainText('172.20.16.1');

  const decoded = await readQr(connect);
  expect(decoded).toBe(`http://192.168.1.50:${desktop.port}/doctor/`);
  expect(decoded).not.toMatch(/pin|token|rx_|[?#]/i);
  for (const pin of Object.values(PINS)) expect(decoded).not.toContain(pin);

  await connect.locator('input[value="10.0.0.7"]').check();
  await expect(connect.locator('#connect-url')).toHaveText(`http://10.0.0.7:${desktop.port}/doctor/`);
  await expect.poll(() => readQr(connect)).toBe(`http://10.0.0.7:${desktop.port}/doctor/`);
});

test('the QR code hides after the time limit', async ({ desktop }) => {
  const app = await desktop.launch({ E_PRESCRIPTION_QR_TIMEOUT_MS: '1500' });
  await app.firstWindow();
  await setInterfaces(app, { 'Wi-Fi': [v4('192.168.1.50')] });
  await desktop.setUp(app);
  const connect = await windowMatching(app, /connect\.html/);
  await expect(connect.locator('#connect-qr')).toBeVisible();
  await expect(connect.locator('#connect-hidden-text')).toHaveText('The QR code was hidden after 2 minutes.');
  await expect(connect.locator('#connect-qr')).toBeHidden();
  await connect.getByRole('button', { name: 'Show the QR code again' }).click();
  await expect(connect.locator('#connect-qr')).toBeVisible();
});

test("presence: the QR code hides when the iPad connects, and a changed address warns on the pharmacy screen", async ({ desktop }) => {
  const app = await desktop.launch();
  await app.firstWindow();
  // The doctor's tablet (a separate browser) reaches this PC at 127.0.0.1,
  // which the fake adapter list says is the clinic WiFi address.
  await setInterfaces(app, { 'Wi-Fi': [v4('127.0.0.1')] });
  const pharmacy = await desktop.setUp(app);
  await unlockScreen(pharmacy, PINS.pharmacy);
  await pharmacy.getByRole('button', { name: 'Start receiving' }).click();
  const presence = pharmacy.locator('#doctor-presence');
  await expect(presence).toHaveText("Doctor's iPad not connected");
  const connect = await windowMatching(app, /connect\.html/);
  await expect(connect.locator('#connect-qr')).toBeVisible();

  const { browser, page: doctor } = await doctorBrowser(`http://127.0.0.1:${desktop.port}`);
  try {
    await doctor.goto('/doctor/');
    await expect(doctor.locator('#conn')).toHaveText('Connected');
    await expect(connect.locator('#connect-hidden-text')).toHaveText("The doctor's iPad is connected.");
    await expect(connect.locator('#connect-qr')).toBeHidden();
    await expect(presence).toHaveText("Doctor's iPad connected");
    await expect.poll(() => JSON.parse(fs.readFileSync(desktop.settingsFile, 'utf8')).doctorAddress).toBe('127.0.0.1');
    await expect(pharmacy.locator('#address-warning')).toBeHidden();

    // The router gives this PC a new address.
    await connect.getByRole('button', { name: 'Close' }).click();
    await setInterfaces(app, { 'Wi-Fi': [v4('192.168.1.51')] });
    const warning = pharmacy.locator('#address-warning');
    await expect(warning).toContainText("This PC's address changed. The doctor's iPad must reconnect.");
    await warning.getByRole('button', { name: 'Show the QR code' }).click();
    const again = await windowMatching(app, /connect\.html/);
    await expect(again.locator('#connect-url')).toHaveText(`http://192.168.1.51:${desktop.port}/doctor/`);
  } finally {
    await browser.close();
  }
  await expect(presence).toHaveText("Doctor's iPad not connected");
});

test('backups: Back up now, one after End Session, and the last backup time in Settings', async ({ desktop }) => {
  const app = await desktop.launch();
  const pharmacy = await desktop.setUp(app);
  await expect(pharmacy).toHaveURL(/\/pharmacy\/$/);

  await clickTray(app, 'backup');
  await expect.poll(() => backupFolders(desktop.archiveDir).length).toBe(1);

  // A clinic session, ended by the pharmacist: a backup follows the PDF.
  const doctorCookie = (await loginCookie(desktop.base, 'doctor', PINS.doctor)).cookie;
  const pharmacyCookie = (await loginCookie(desktop.base, 'pharmacy', PINS.pharmacy)).cookie;
  const socketFor = (role, cookie) =>
    io(desktop.base, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { role }, extraHeaders: { cookie } });
  const emit = (socket, event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));
  const doctor = socketFor('doctor', doctorCookie);
  const pharmacist = socketFor('pharmacy', pharmacyCookie);
  try {
    const started = await emit(doctor, 'session:start', {});
    const sent = await emit(doctor, 'prescription:new', {
      kind: 'typed',
      patientRef: 'TOKEN-001',
      lines: [{ medicine: 'Test Medicine 10mg', dosage: '1 tablet', instructions: 'Twice daily' }],
      requestId: 'req-backup-test-0001',
      sessionId: started.session.id
    });
    expect(sent.ok).toBe(true);
    expect((await emit(pharmacist, 'session:end', { sessionId: started.session.id })).ok).toBe(true);
  } finally {
    doctor.disconnect();
    pharmacist.disconnect();
  }
  await expect.poll(() => backupFolders(desktop.archiveDir).length).toBe(2);
  const newest = backupFolders(desktop.archiveDir).sort().pop();
  const copy = openDb(path.join(desktop.archiveDir, 'backups', newest));
  try {
    expect(copy.prepare("SELECT patient_ref FROM prescriptions").all()).toEqual([{ patient_ref: 'TOKEN-001' }]);
  } finally {
    copy.close();
  }

  await clickTray(app, 'settings');
  const settings = await windowMatching(app, /mode=settings/);
  await settings.locator('#unlock-pin').fill(PINS.pharmacy);
  await settings.locator('#unlock-submit').click();
  await expect(settings.locator('#settings-backup')).toContainText('Last backup:');
  await expect(settings.locator('#settings-backup')).not.toContainText('FAILED');
});

test('a data folder in the old roaming location is moved to the local folder before the server starts', async ({ desktop }) => {
  const oldData = path.join(desktop.userData, 'data');
  const db = openDb(oldData);
  db.prepare("INSERT INTO sessions (started_at, status) VALUES ('2026-12-01T09:00:00.000Z', 'open')").run();
  db.close();
  fs.writeFileSync(path.join(oldData, 'session-secret'), 'b'.repeat(64));

  const app = await desktop.launch();
  const pharmacy = await desktop.setUp(app);
  await expect(pharmacy).toHaveURL(/\/pharmacy\/$/);
  expect(fs.existsSync(oldData)).toBe(false);
  expect(fs.readFileSync(path.join(desktop.dataDir, 'session-secret'), 'utf8')).toBe('b'.repeat(64));
  // The server runs on the moved database: the open session is there.
  const { cookie } = await loginCookie(desktop.base, 'pharmacy', PINS.pharmacy);
  const current = await (await fetch(`${desktop.base}/api/session/current`, { headers: { cookie } })).json();
  expect(current.session.startedAt).toBe('2026-12-01T09:00:00.000Z');
  expect(fs.readFileSync(path.join(desktop.localData, 'logs', 'app.log'), 'utf8')).toMatch(/Moved the data folder .* \(verified\)/);
});
