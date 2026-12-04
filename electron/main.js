// The e-Prescription desktop app for the pharmacy PC (Electron main
// process). It runs the existing server (server.js) inside the app, shows
// the existing pharmacy screen in a window, and stays in the system tray:
// closing the window never stops the server, so the doctor's iPad can keep
// sending. Quit (tray menu) asks first, then shuts the server down cleanly.
'use strict';

const os = require('os');
const path = require('path');
const electron = require('electron');
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, powerSaveBlocker, safeStorage, session } = electron;
const { appPaths } = require('./paths');
const { startLogFile } = require('./logger');
const settingsStore = require('./settings');
const { createServerHost, PortInUseError } = require('./server-host');
const { createPowerKeeper } = require('./power');
const { isUiUrl, webPreferences, guardContents, denyPermissions, UI_DIR } = require('./security');
const { lanAddresses, doctorUrl, addressChanged } = require('./network');
const { qrModules } = require('./qr');
const { migrateDataDir } = require('./migrate-data');
const { createBackups } = require('./backups');

// Tests (tests/electron/) run the app in temp folders on a free port.
if (process.env.E_PRESCRIPTION_USER_DATA) app.setPath('userData', process.env.E_PRESCRIPTION_USER_DATA);
const localData =
  process.env.E_PRESCRIPTION_LOCAL_DATA ||
  (process.env.E_PRESCRIPTION_USER_DATA
    ? path.join(process.env.E_PRESCRIPTION_USER_DATA, 'local')
    : path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'e-Prescription'));
const paths = appPaths(app.getPath('userData'), localData);
const TEST_HOOKS = process.env.E_PRESCRIPTION_TEST === '1';
// The QR code hides after 2 minutes (tests may shorten it).
const QR_TIMEOUT_MS = (TEST_HOOKS && Number(process.env.E_PRESCRIPTION_QR_TIMEOUT_MS)) || 2 * 60 * 1000;
const NETWORK_CHECK_MS = 10_000;

const ICON = path.join(__dirname, 'assets', 'icon.png');
const TRAY_ICON = path.join(__dirname, 'assets', 'tray.png');
const PRELOAD = path.join(__dirname, 'preload-ui.js');
const MAX_SETTINGS_TRIES = 5;
const SETTINGS_LOCK_MS = 60_000;

const UI_PAGES = {
  setup: { file: 'setup.html', query: { mode: 'setup' }, width: 620, height: 820, title: 'Set up e-Prescription' },
  settings: { file: 'setup.html', query: { mode: 'settings' }, width: 620, height: 920, title: 'e-Prescription settings' },
  connect: { file: 'connect.html', width: 620, height: 760, title: "Connect the doctor's iPad" },
  error: { file: 'error.html', width: 620, height: 420, title: 'e-Prescription cannot start' }
};

// safeStorage uses Windows DPAPI: only this Windows user can decrypt.
const cipher = {
  encrypt: async (text) => (await safeStorage.encryptStringAsync(text)).toString('base64'),
  decrypt: async (stored) => {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(stored, 'base64'));
    return { text: result, reEncrypt: shouldReEncrypt };
  }
};

let settings = null;
let pharmacyWindow = null;
let tray = null;
let trayMenu = null;
let quitting = false;
let errorMessage = '';
let hintShown = false;
let networkTimer = null;
let lastAddressChanged = false;
let readInterfaces = () => os.networkInterfaces(); // tests replace it
const uiWindows = new Map(); // page name -> BrowserWindow
const unlocked = new Set(); // webContents ids that entered the pharmacy PIN in Settings
const settingsTries = { count: 0, lockedUntil: 0 };

const power = createPowerKeeper(powerSaveBlocker);
const backups = createBackups({
  dataDir: paths.dataDir,
  getArchiveDir: () => settings && settings.archiveDir,
  stateFile: paths.backupStateFile
});
const host = createServerHost({
  dataDir: paths.dataDir,
  onSessionChange: (open) => power.set(open),
  // A backup after every End Session (the PDF is written first).
  onSessionEnded: () => backups.run('after End Session'),
  onDoctorConnect: (address) => doctorConnected(address),
  desktop: {
    getStatus: () => ({ addressChanged: addressChanged(settings && settings.doctorAddress, addresses()) }),
    openConnect: () => openUi('connect')
  }
});

const port = () => Number(process.env.E_PRESCRIPTION_PORT) || (settings && settings.port) || settingsStore.DEFAULT_PORT;
const pharmacyUrl = () => `http://localhost:${port()}/pharmacy/`;

// One copy only: a second launch shows this one's window and exits.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  startLogFile(paths.logsDir);
  app.on('second-instance', () => openMain());
  // Keep running in the tray when every window is closed.
  app.on('window-all-closed', () => {});
  // Anything that asks the app to quit (other than Windows shutting down)
  // goes through the same warning as the tray's Quit.
  app.on('before-quit', (event) => {
    if (!quitting) {
      event.preventDefault();
      confirmQuit();
    }
  });
  app.on('web-contents-created', (_event, contents) => guardContents(contents, port));
  app.whenReady().then(ready);
}

async function ready() {
  Menu.setApplicationMenu(null);
  denyPermissions(session.defaultSession);
  registerIpc();
  createTray();
  if (TEST_HOOKS) {
    globalThis.__ePrescriptionTest = {
      menu: () => trayMenu,
      power,
      shutdown,
      port,
      paths,
      pharmacyWindow: () => pharmacyWindow,
      uiWindow: (page) => uiWindows.get(page),
      setInterfaces: (fake) => {
        readInterfaces = () => fake;
        checkNetwork();
      }
    };
  }
  // Before anything opens the database: move it out of the roaming folder.
  migrateDataDir({ from: paths.oldDataDir, to: paths.dataDir });
  try {
    settings = await settingsStore.loadSettings(paths.settingsFile, cipher);
    if (settings && settings.reEncrypt) await settingsStore.saveSettings(paths.settingsFile, settings, cipher);
  } catch (err) {
    console.error('Could not read settings:', err.message);
    return showError(
      `The settings file could not be read (${err.message}). Prescriptions are safe in ${paths.dataDir}. Call support.`
    );
  }
  if (!settings) return openUi('setup');
  await startAndShow();
}

async function startAndShow() {
  try {
    await host.start({ ...settings, port: port() });
  } catch (err) {
    console.error('Server did not start:', err.message);
    return showError(err instanceof PortInUseError ? err.message : `The e-Prescription server could not start: ${err.message}`);
  }
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true }); // starts at Windows sign-in
  tray.setToolTip("e-Prescription is running. The doctor's iPad can send prescriptions.");
  showPharmacy();
  if (!networkTimer) networkTimer = setInterval(checkNetwork, NETWORK_CHECK_MS);
  checkNetwork();
}

// ---- Network address and the doctor's iPad ----------------------------------

const addresses = () => lanAddresses(readInterfaces());

// Tells the pharmacy screen when this PC no longer has the address the
// iPad was connected with (for example after the router gave it a new one).
function checkNetwork() {
  const changed = addressChanged(settings && settings.doctorAddress, addresses());
  if (changed !== lastAddressChanged) {
    lastAddressChanged = changed;
    console.warn(changed ? `This PC no longer has the address the iPad uses (${settings.doctorAddress}).` : 'The iPad address is available again.');
  }
  const server = host.current();
  if (server) server.pushDesktopStatus();
}

// A doctor screen connected through `address`: remember it (if it is one of
// this PC's LAN addresses) and hide the QR code.
async function doctorConnected(address) {
  const connect = uiWindows.get('connect');
  if (connect) connect.webContents.send('ui:doctor-connected');
  if (!settings || !addresses().some((a) => a.address === address) || settings.doctorAddress === address) return;
  settings = { ...settings, doctorAddress: address };
  await settingsStore.saveSettings(paths.settingsFile, settings, cipher);
  console.log(`The doctor's iPad is connected through ${address}.`);
  checkNetwork();
}

async function backUpNow() {
  const result = await backups.run('Back up now');
  if (!tray) return;
  tray.displayBalloon({
    iconType: result.ok ? 'info' : 'error',
    title: result.ok ? 'Backup saved' : 'Backup FAILED',
    content: result.ok ? `${result.prescriptions} prescriptions saved to ${result.folder}` : result.error
  });
}

function showError(message) {
  errorMessage = message;
  if (tray) tray.setToolTip('e-Prescription is NOT running. Open it to see why.');
  openUi('error');
}

// ---- Windows ------------------------------------------------------------

function showPharmacy() {
  if (!pharmacyWindow) {
    pharmacyWindow = new BrowserWindow({
      width: 1366,
      height: 768,
      useContentSize: true,
      show: false,
      title: 'e-Prescription — Pharmacy',
      icon: ICON,
      autoHideMenuBar: true,
      webPreferences: webPreferences()
    });
    pharmacyWindow.once('ready-to-show', () => pharmacyWindow && pharmacyWindow.show());
    // Closing the window hides it; the server keeps running.
    pharmacyWindow.on('close', (event) => {
      if (quitting) return;
      event.preventDefault();
      pharmacyWindow.hide();
      showTrayHint();
    });
    // Windows is signing out or shutting down: close the server cleanly.
    pharmacyWindow.on('session-end', () => shutdown());
    pharmacyWindow.on('closed', () => {
      pharmacyWindow = null;
    });
    pharmacyWindow.loadURL(pharmacyUrl());
    return;
  }
  if (pharmacyWindow.isMinimized()) pharmacyWindow.restore();
  pharmacyWindow.show();
  pharmacyWindow.focus();
}

function showTrayHint() {
  if (hintShown || !tray) return;
  hintShown = true;
  tray.displayBalloon({
    iconType: 'info',
    title: 'e-Prescription is still running',
    content: "Prescriptions from the doctor's iPad still arrive. Click the tray icon to open the window."
  });
}

function openMain() {
  if (host.current()) return showPharmacy();
  if (!settings && !errorMessage) return openUi('setup');
  return openUi(errorMessage ? 'error' : 'setup');
}

function openUi(page) {
  const existing = uiWindows.get(page);
  if (existing) {
    existing.show();
    existing.focus();
    return existing;
  }
  const spec = UI_PAGES[page];
  const win = new BrowserWindow({
    width: spec.width,
    height: spec.height,
    useContentSize: true,
    title: spec.title,
    icon: ICON,
    autoHideMenuBar: true,
    show: false,
    webPreferences: webPreferences(PRELOAD)
  });
  uiWindows.set(page, win);
  const contentsId = win.webContents.id;
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    uiWindows.delete(page);
    unlocked.delete(contentsId);
    // First-run setup closed without saving: nothing is running, so leave.
    if (page === 'setup' && !settings && !quitting) shutdown();
  });
  win.loadFile(path.join(UI_DIR, spec.file), { query: spec.query || {} });
  return win;
}

// ---- Tray -----------------------------------------------------------------

function createTray() {
  tray = new Tray(nativeImage.createFromPath(TRAY_ICON));
  tray.setToolTip('e-Prescription');
  trayMenu = Menu.buildFromTemplate([
    { id: 'open', label: 'Open', click: () => openMain() },
    { id: 'connect', label: "Connect doctor's iPad", click: () => openUi('connect') },
    { id: 'settings', label: 'Settings', click: () => openUi(settings ? 'settings' : 'setup') },
    { id: 'backup', label: 'Back up now', click: () => backUpNow() },
    { type: 'separator' },
    { id: 'quit', label: 'Quit', click: () => confirmQuit() }
  ]);
  tray.setContextMenu(trayMenu);
  tray.on('click', () => openMain());
  tray.on('double-click', () => openMain());
}

// ---- Quit -------------------------------------------------------------------

async function confirmQuit() {
  if (quitting) return;
  if (host.current()) {
    const parent = pharmacyWindow && pharmacyWindow.isVisible() ? pharmacyWindow : undefined;
    const options = {
      type: 'warning',
      title: 'Quit e-Prescription',
      message: 'Quit e-Prescription?',
      detail: "The doctor's iPad will not be able to send prescriptions until you start the app again.",
      buttons: ['Keep running', 'Quit'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    };
    const { response } = parent
      ? await electron.dialog.showMessageBox(parent, options)
      : await electron.dialog.showMessageBox(options);
    if (response !== 1) return;
  }
  await shutdown();
}

// Stops the server (connections, any PDF being written, the database),
// then exits.
async function shutdown() {
  if (quitting) return;
  quitting = true;
  clearInterval(networkTimer);
  power.set(false);
  const clean = await host.stop();
  if (tray) tray.destroy();
  app.exit(clean ? 0 : 1);
}

// ---- The app's own pages (electron/ui/) -------------------------------------

// The connect window's choice of address: the one the iPad last used if this
// PC still has it, else the best LAN address.
function connectState() {
  const list = addresses();
  const remembered = settings && settings.doctorAddress;
  const chosen = list.some((a) => a.address === remembered) ? remembered : list.length ? list[0].address : '';
  return { addresses: list, chosen, port: port(), qrTimeoutMs: QR_TIMEOUT_MS };
}

function lastBackup() {
  const state = backups.state();
  return { at: state.lastBackupAt || null, error: state.lastError || null, errorAt: state.lastErrorAt || null };
}

function registerIpc() {
  // Only the app's own pages may call; a page from the server never can.
  const handle = (channel, fn) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!event.senderFrame || !isUiUrl(event.senderFrame.url)) throw new Error('Not allowed.');
      return fn(event, ...args);
    });

  handle('ui:get-state', () => ({
    firstRun: !settings,
    defaultClinicName: settingsStore.DEFAULT_CLINIC_NAME,
    suggestedArchive: settingsStore.suggestArchiveDir({ home: os.homedir() }),
    running: Boolean(host.current()),
    connect: connectState(),
    error: errorMessage
  }));

  // The QR code for one of this PC's addresses: the doctor URL only.
  handle('ui:qr', (_event, address) => {
    if (!host.current() || !addresses().some((a) => a.address === address)) return null;
    const url = doctorUrl(address, port());
    return { url, modules: qrModules(url) };
  });

  handle('ui:open-connect', () => {
    openUi('connect');
  });

  handle('ui:choose-folder', async (event, current) => {
    const options = {
      title: 'Choose the archive folder',
      defaultPath: current || settingsStore.suggestArchiveDir({ home: os.homedir() }) || os.homedir(),
      properties: ['openDirectory', 'createDirectory', 'promptToCreate']
    };
    const parent = BrowserWindow.fromWebContents(event.sender);
    const result = await electron.dialog.showOpenDialog(parent, options);
    return result.canceled ? null : result.filePaths[0] || null;
  });

  handle('ui:save-setup', async (event, values) => {
    if (settings) return { ok: false, problems: ['Setup is already done. Use Settings in the tray menu.'] };
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      return { ok: false, problems: ['Windows cannot encrypt the PINs for this user, so they cannot be saved safely. Call support.'] };
    }
    const next = {
      clinicName: String(values.clinicName || '').trim(),
      archiveDir: String(values.archiveDir || '').trim(),
      port: settingsStore.DEFAULT_PORT,
      pins: { doctor: values.doctorPin, pharmacy: values.pharmacyPin }
    };
    const { problems, warnings } = settingsStore.validateSettings(next, {
      dataDir: paths.dataDir,
      typedAgain: { doctor: values.doctorPinAgain, pharmacy: values.pharmacyPinAgain }
    });
    if (problems.length) return { ok: false, problems };
    await settingsStore.saveSettings(paths.settingsFile, next, cipher);
    settings = next;
    for (const warning of warnings) console.warn(warning);
    console.log('First-run setup saved.');
    const setupWindow = BrowserWindow.fromWebContents(event.sender);
    setImmediate(async () => {
      await startAndShow();
      if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
      // The last step of setup: connect the doctor's iPad.
      if (host.current()) openUi('connect');
    });
    return { ok: true, warnings };
  });

  handle('ui:unlock-settings', (event, pin) => {
    if (!settings) return { ok: false, error: 'Setup is not done yet.' };
    const now = Date.now();
    if (settingsTries.lockedUntil > now) {
      return { ok: false, error: `Too many wrong PINs. Try again in ${Math.ceil((settingsTries.lockedUntil - now) / 1000)} seconds.` };
    }
    if (!settingsStore.samePin(pin, settings.pins.pharmacy)) {
      settingsTries.count += 1;
      if (settingsTries.count >= MAX_SETTINGS_TRIES) {
        settingsTries.count = 0;
        settingsTries.lockedUntil = now + SETTINGS_LOCK_MS;
      }
      return { ok: false, error: 'Wrong pharmacy PIN.' };
    }
    settingsTries.count = 0;
    unlocked.add(event.sender.id);
    return { ok: true, clinicName: settings.clinicName, archiveDir: settings.archiveDir, lastBackup: lastBackup() };
  });

  handle('ui:save-settings', async (event, values) => {
    if (!settings || !unlocked.has(event.sender.id)) return { ok: false, problems: ['Enter the pharmacy PIN first.'] };
    const changing = { doctor: Boolean(values.doctorPin), pharmacy: Boolean(values.pharmacyPin) };
    const next = {
      clinicName: String(values.clinicName || '').trim(),
      archiveDir: String(values.archiveDir || '').trim(),
      port: settings.port,
      pins: {
        doctor: changing.doctor ? values.doctorPin : settings.pins.doctor,
        pharmacy: changing.pharmacy ? values.pharmacyPin : settings.pins.pharmacy
      }
    };
    const { problems, warnings } = settingsStore.validateSettings(next, {
      dataDir: paths.dataDir,
      typedAgain: {
        doctor: changing.doctor ? values.doctorPinAgain : next.pins.doctor,
        pharmacy: changing.pharmacy ? values.pharmacyPinAgain : next.pins.pharmacy
      }
    });
    if (problems.length) return { ok: false, problems };
    const pinsChanged = next.pins.doctor !== settings.pins.doctor || next.pins.pharmacy !== settings.pins.pharmacy;
    await settingsStore.saveSettings(paths.settingsFile, next, cipher);
    settings = next;
    // A new PIN logs every device out (both screens), e.g. after a lost iPad.
    if (pinsChanged) settingsStore.rotateSessionSecret(paths.dataDir);
    console.log(pinsChanged ? 'Settings saved; PIN changed, every screen must log in again.' : 'Settings saved.');
    try {
      await host.restart({ ...settings, port: port() });
    } catch (err) {
      showError(err instanceof PortInUseError ? err.message : `The e-Prescription server could not restart: ${err.message}`);
      return { ok: false, problems: ['Saved, but the server could not restart. See the message window.'] };
    }
    if (pharmacyWindow) pharmacyWindow.loadURL(pharmacyUrl());
    return { ok: true, loggedOut: pinsChanged, warnings };
  });

  handle('ui:retry', async (event) => {
    errorMessage = '';
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.destroy();
    if (!settings) openUi('setup');
    else await startAndShow();
    return null;
  });

  handle('ui:quit', () => confirmQuit());

  handle('ui:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.close();
  });
}
