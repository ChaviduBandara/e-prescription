// The desktop app's settings (settings.json in the user-data folder):
// clinic name, archive folder, port and the two PINs.
//
// PINs are stored encrypted with Electron safeStorage (Windows DPAPI: only
// this Windows user on this PC can decrypt them), never as plain text, and
// are never sent back to a page. This module takes the cipher as an
// argument ({ async encrypt(text) -> base64, async decrypt(base64) ->
// { text, reEncrypt } }) so it can be tested without Electron.
// `reEncrypt` means Windows has a newer key: save the settings again.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { checkConfig } = require('../scripts/check-config');

const DEFAULT_PORT = 3000;
const DEFAULT_CLINIC_NAME = 'Channeling Center';
const MAX_CLINIC_NAME = 100;
const FILE_VERSION = 1;

// -> { clinicName, archiveDir, port, doctorAddress, pins: { doctor, pharmacy }, reEncrypt },
// or null before first-run setup. A damaged file throws (it is never
// overwritten silently: the PINs would be lost).
async function loadSettings(file, cipher) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const stored = JSON.parse(raw);
  const doctor = await cipher.decrypt(stored.doctorPin);
  const pharmacy = await cipher.decrypt(stored.pharmacyPin);
  return {
    clinicName: stored.clinicName,
    archiveDir: stored.archiveDir,
    port: stored.port || DEFAULT_PORT,
    doctorAddress: stored.doctorAddress || '',
    pins: { doctor: doctor.text, pharmacy: pharmacy.text },
    reEncrypt: doctor.reEncrypt || pharmacy.reEncrypt
  };
}

// Written to a temp file first, then renamed, so a power cut never leaves
// half a settings file.
async function saveSettings(file, settings, cipher) {
  const stored = {
    version: FILE_VERSION,
    clinicName: settings.clinicName,
    archiveDir: settings.archiveDir,
    port: settings.port || DEFAULT_PORT,
    // The address of this PC the doctor's iPad connected with (not secret).
    doctorAddress: settings.doctorAddress || '',
    doctorPin: await cipher.encrypt(settings.pins.doctor),
    pharmacyPin: await cipher.encrypt(settings.pins.pharmacy)
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// checkConfig speaks in .env names; the setup screen speaks plainly.
function plain(message) {
  const text = message
    .replace(/DOCTOR_PIN and PHARMACY_PIN must be different/, 'the doctor PIN and the pharmacy PIN must be different')
    .replace(/DOCTOR_PIN/g, 'the doctor PIN')
    .replace(/PHARMACY_PIN/g, 'the pharmacy PIN')
    .replace(/ARCHIVE_DIR/g, 'the archive folder')
    .replace(/ Remove the quotes around the path in \.env\./, '')
    .replace(/must be a full path such as C:\\\.\.\., not "(.*)"\./, 'must be a full path such as C:\\..., not "$1".');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The same checks as scripts/check-config.js (and src/auth.js pinProblems),
// plus what only a form needs: each PIN typed twice, a clinic name, an
// archive folder. -> { problems: [], warnings: [] }
function validateSettings({ pins, clinicName, archiveDir, port = DEFAULT_PORT }, { dataDir, typedAgain = pins }) {
  const name = String(clinicName || '').trim();
  const folder = String(archiveDir || '').trim();
  const report = checkConfig(
    {
      DOCTOR_PIN: pins.doctor,
      PHARMACY_PIN: pins.pharmacy,
      DEVELOPMENT: false,
      PORT: port,
      DATA_DIR: dataDir,
      ARCHIVE_DIR: folder || dataDir,
      CLINIC_NAME: name
    },
    { PORT: String(port), ARCHIVE_DIR: folder }
  );
  // In the order of the form: PINs, clinic name, archive folder.
  const isPin = (message) => /_PIN/.test(message);
  const problems = report.problems.filter(isPin).map(plain);
  if (pins.doctor !== typedAgain.doctor) problems.push('The two doctor PINs you typed are different.');
  if (pins.pharmacy !== typedAgain.pharmacy) problems.push('The two pharmacy PINs you typed are different.');
  if (!name) problems.push('Enter the clinic name.');
  else if (name.length > MAX_CLINIC_NAME || /[\u0000-\u001f]/.test(name)) problems.push(`The clinic name must be one line of at most ${MAX_CLINIC_NAME} characters.`);
  if (!folder) problems.push('Choose the archive folder.');
  problems.push(...report.problems.filter((message) => !isPin(message)).map(plain));
  const warnings = folder ? report.warnings.map(plain) : [];
  return { problems, warnings };
}

// Google Drive for Desktop's "My Drive" folder, if this PC has one: Mirror
// mode puts it in the user's profile; Stream mode shows it as drive G:.
function suggestArchiveDir({ home, exists = fs.existsSync }) {
  for (const myDrive of [path.join(home, 'My Drive'), 'G:\\My Drive']) {
    if (exists(myDrive)) return path.join(myDrive, 'e-Prescription');
  }
  return '';
}

// Compares a typed PIN with the stored one in constant time.
function samePin(typed, stored) {
  const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();
  return typeof typed === 'string' && crypto.timingSafeEqual(digest(typed), digest(stored));
}

// A new random login-signing secret, written over DATA_DIR/session-secret.
// Every device's login is signed with the old one, so all of them must log
// in again: the lost-tablet procedure.
function rotateSessionSecret(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'session-secret');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

module.exports = {
  loadSettings,
  saveSettings,
  validateSettings,
  suggestArchiveDir,
  samePin,
  rotateSessionSecret,
  DEFAULT_PORT,
  DEFAULT_CLINIC_NAME
};
