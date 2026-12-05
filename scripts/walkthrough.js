// Screenshot walkthrough of one full clinic session, for docs/screenshots/.
// Dev only (needs the dev dependencies; not part of the installer):
//
//   node scripts/walkthrough.js [output folder, default docs/screenshots]
//
// It runs the real desktop app (Electron) in a temp folder, exactly as the
// tests do (tests/electron/fixtures.js): first-run setup, the QR code, the
// pharmacy PIN, then the doctor on an iPad-sized WebKit page (1024x1366)
// and the pharmacy on a 1366x768 Chromium page. 3 typed prescriptions (one
// with Sinhala instructions) and 2 handwritten ones, all dispensed, End
// Session, the PDF (page 1 rendered on macOS) and the automatic backup.
// Made-up data only. The QR window shows a fake address (192.168.1.20).
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { _electron, chromium, webkit, expect } = require('@playwright/test');
const { fillSetup, windowMatching, freePort, stopApp, unlockScreen, clickTray, PINS } = require('../tests/electron/fixtures');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'docs', 'screenshots'));
const FAKE_WIFI = { 'Wi-Fi': [{ address: '192.168.1.20', family: 'IPv4', internal: false }] };

const TYPED = [
  { ref: 'TOKEN-101', lines: [['Test Medicine 10mg', '1 tablet', 'Twice daily after meals']] },
  { ref: 'TOKEN-102', lines: [['Test Syrup 5ml', '5 ml', 'දිනකට තුන් වරක් ආහාරයෙන් පසු']] },
  {
    ref: 'TOKEN-103',
    lines: [
      ['Test Tablet 250mg', '2 tablets', 'At night'],
      ['Test Cream 1%', 'Thin layer', 'Morning and evening']
    ]
  }
];
const HANDWRITTEN = ['TOKEN-104', 'TOKEN-105'];

// What the clinic would see in the archive-folder box (the script itself
// uses a temp folder, which is put back before anything is saved).
const EXAMPLE_ARCHIVE = 'C:\\Users\\Pharmacist\\My Drive\\e-Prescription';

const saved = [];
async function shot(page, name, { fullPage = false } = {}) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, scale: 'css', fullPage });
  saved.push(file);
}

// Screenshot of the app's setup or Settings window, whole page, with the
// archive folder shown as the clinic's would be. The real value is restored.
async function shotWithExamplePath(page, selector, name) {
  const real = await page.locator(selector).inputValue();
  await page.locator(selector).fill(EXAMPLE_ARCHIVE);
  await shot(page, name, { fullPage: true });
  await page.locator(selector).fill(real);
}

// A few strokes, like a short handwritten prescription.
async function draw(page) {
  const box = await page.locator('#pad').boundingBox();
  const strokes = [
    [[0.08, 0.1], [0.2, 0.08], [0.32, 0.12], [0.44, 0.09]],
    [[0.08, 0.22], [0.14, 0.3], [0.22, 0.2], [0.3, 0.3], [0.38, 0.21]],
    [[0.1, 0.4], [0.5, 0.42]],
    [[0.1, 0.52], [0.18, 0.6], [0.26, 0.52], [0.34, 0.6], [0.42, 0.52], [0.5, 0.6]]
  ];
  for (const stroke of strokes) {
    await page.mouse.move(box.x + stroke[0][0] * box.width, box.y + stroke[0][1] * box.height);
    await page.mouse.down();
    for (const [x, y] of stroke.slice(1)) await page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 10 });
    await page.mouse.up();
  }
}

function portFree(port) {
  return new Promise((resolve) => {
    const probe = require('net').createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });
}

// New cards scroll into view smoothly; wait for that, then go to the top.
async function toTop(page) {
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(200);
}

async function send(doctor) {
  await doctor.getByRole('button', { name: 'Send' }).click();
  await expect(doctor.locator('#send-status')).toContainText('Sent RX-');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e-prescription-walkthrough-'));
  const userData = path.join(root, 'user');
  const localData = path.join(root, 'local');
  const archiveDir = path.join(root, 'My Drive', 'e-Prescription');
  fs.mkdirSync(path.dirname(archiveDir), { recursive: true });
  // The clinic's port (3000) if it is free here, so the QR window shows
  // what the clinic will see; any free port otherwise.
  const port = (await portFree(3000)) ? 3000 : await freePort();
  const base = `http://localhost:${port}`;
  const env = { ...process.env, E_PRESCRIPTION_USER_DATA: userData, E_PRESCRIPTION_LOCAL_DATA: localData, E_PRESCRIPTION_PORT: String(port), E_PRESCRIPTION_TEST: '1' };
  delete env.ELECTRON_RUN_AS_NODE;

  const app = await _electron.launch({ args: [ROOT], cwd: ROOT, env });
  const browsers = [];
  try {
    // ---- Desktop app: first-run setup and the QR code ----
    const setup = await app.firstWindow(); // the app's test hooks exist from here
    await app.evaluate((_e, wifi) => globalThis.__ePrescriptionTest.setInterfaces(wifi), FAKE_WIFI);
    await fillSetup(setup, { doctor: PINS.doctor, pharmacy: PINS.pharmacy, archiveDir });
    await setup.locator('#setup-clinic-name').fill('Test Clinic');
    await shotWithExamplePath(setup, '#setup-archive-dir', '01-desktop-first-run-setup');
    await setup.locator('#setup-save').click();
    const connect = await windowMatching(app, /connect\.html/);
    await expect(connect.locator('#connect-url')).toHaveText('http://192.168.1.20:' + port + '/doctor/');
    await shot(connect, '02-desktop-connect-ipad-qr');
    await app.evaluate(() => globalThis.__ePrescriptionTest.uiWindow('connect').close());

    const appWindow = await windowMatching(app, /\/pharmacy\/$/);
    await expect(appWindow.locator('.pin__input')).toBeVisible();
    await shot(appWindow, '03-desktop-pharmacy-pin');
    await unlockScreen(appWindow, PINS.pharmacy);
    await appWindow.getByRole('button', { name: 'Start receiving' }).click();
    await expect(appWindow.locator('#health-line')).toContainText('archive folder OK');
    await shot(appWindow, '04-desktop-pharmacy-ready');

    // ---- Doctor: iPad-sized WebKit (stands in for iPad Safari) ----
    const ipad = await webkit.launch();
    browsers.push(ipad);
    const doctor = await (await ipad.newContext({ baseURL: base, viewport: { width: 1024, height: 1366 }, hasTouch: true })).newPage();
    await doctor.goto('/doctor/');
    await expect(doctor.locator('.pin__input')).toBeVisible();
    await shot(doctor, '05-ipad-doctor-pin');
    await unlockScreen(doctor, PINS.doctor);
    await expect(doctor.getByRole('button', { name: 'Start Session' })).toBeVisible();
    await shot(doctor, '06-ipad-start-session');

    // ---- Pharmacy: 1366x768 Chromium (same screen as the app window) ----
    const pc = await chromium.launch();
    browsers.push(pc);
    const pharmacyContext = await pc.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    await pharmacyContext.addInitScript(() => {
      HTMLMediaElement.prototype.play = () => Promise.resolve(); // no speakers in a script
    });
    const pharmacy = await pharmacyContext.newPage();
    await pharmacy.goto('/pharmacy/');
    await unlockScreen(pharmacy, PINS.pharmacy);
    await pharmacy.getByRole('button', { name: 'Start receiving' }).click();

    await doctor.getByRole('button', { name: 'Start Session' }).tap();
    await expect(doctor.locator('#session')).toBeVisible();

    for (const [i, rx] of TYPED.entries()) {
      await doctor.locator('#patient-ref').fill(rx.ref);
      for (const [n, [medicine, dosage, instructions]] of rx.lines.entries()) {
        if (n > 0) await doctor.getByRole('button', { name: '+ Add line' }).click();
        await doctor.getByLabel(`Medicine, line ${n + 1}`).fill(medicine);
        await doctor.getByLabel(`Dosage, line ${n + 1}`).fill(dosage);
        await doctor.getByLabel(`Instructions, line ${n + 1}`).fill(instructions);
      }
      if (i === 1) await shot(doctor, '07-ipad-typed-sinhala');
      await send(doctor);
    }
    for (const [i, ref] of HANDWRITTEN.entries()) {
      await doctor.locator('#patient-ref').fill(ref);
      await doctor.locator('.mode__option', { hasText: 'Handwrite' }).click();
      await draw(doctor);
      if (i === 0) await shot(doctor, '08-ipad-handwriting');
      await send(doctor);
      await doctor.locator('.mode__option', { hasText: 'Typed' }).click();
    }
    await shot(doctor, '09-ipad-sent-list');

    await expect(pharmacy.locator('#queue .rx-card')).toHaveCount(5);
    await expect(pharmacy.locator('.rx-image-view[data-state="ready"]')).toHaveCount(2);
    await toTop(pharmacy);
    await shot(pharmacy, '10-pharmacy-queue-and-notice');
    await pharmacy.locator('#notice').click();
    await pharmacy.locator('.rx-image').first().click();
    await expect(pharmacy.locator('#viewer')).toBeVisible();
    await shot(pharmacy, '11-pharmacy-handwriting-full-screen');
    await pharmacy.locator('#viewer-close').click();

    while ((await pharmacy.locator('#queue .btn--success').count()) > 0) {
      const before = await pharmacy.locator('#queue .rx-card').count();
      await pharmacy.locator('#queue .btn--success').first().click();
      await expect(pharmacy.locator('#queue .rx-card')).toHaveCount(before - 1);
    }
    await toTop(pharmacy);
    await shot(pharmacy, '12-pharmacy-all-dispensed');
    await expect(doctor.locator('.badge--dispensed')).toHaveCount(5);
    await shot(doctor, '13-ipad-all-dispensed');

    await pharmacy.getByRole('button', { name: 'End Session' }).click();
    await expect(pharmacy.locator('#end-dialog')).toBeVisible();
    await shot(pharmacy, '14-pharmacy-end-session-confirm');
    await pharmacy.locator('#end-confirm').click();
    await expect(pharmacy.locator('#ended-note')).toContainText('Archived as');
    await shot(pharmacy, '15-pharmacy-session-ended');
    await expect(doctor.locator('#ended-note')).toBeVisible();

    // ---- The PDF and the backup ----
    const pdfs = fs.readdirSync(archiveDir).filter((f) => f.endsWith('.pdf'));
    if (pdfs.length !== 1) throw new Error(`expected one PDF, found: ${pdfs.join(', ')}`);
    const backups = path.join(archiveDir, 'backups');
    await expect.poll(() => (fs.existsSync(backups) ? fs.readdirSync(backups).filter((f) => f.startsWith('data-')) : []).length, { timeout: 15_000 }).toBe(1);
    if (process.platform === 'darwin') {
      // Quick Look renders page 1 of the PDF as a picture.
      execFileSync('qlmanage', ['-t', '-s', '1400', '-o', root, path.join(archiveDir, pdfs[0])], { stdio: 'ignore' });
      const file = path.join(OUT, '16-archive-pdf-page-1.png');
      fs.copyFileSync(path.join(root, `${pdfs[0]}.png`), file);
      saved.push(file);
    }

    await clickTray(app, 'settings');
    const settings = await windowMatching(app, /mode=settings/);
    await settings.locator('#unlock-pin').fill(PINS.pharmacy);
    await settings.locator('#unlock-submit').click();
    await expect(settings.locator('#settings-backup')).toContainText('Last backup:');
    await shotWithExamplePath(settings, '#settings-archive-dir', '17-desktop-settings-last-backup');

    console.log(`PDF: ${pdfs[0]}; backup: ${fs.readdirSync(backups).join(', ')}`);
  } finally {
    for (const browser of browsers) await browser.close();
    await stopApp(app);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
  console.log(`Saved ${saved.length} screenshots:\n${saved.map((f) => `  ${path.relative(ROOT, f)}`).join('\n')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
