// Phase 8: deploy/.env.example and scripts/check-config.js, which
// install.ps1 uses to read .env exactly as the server does.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');
const { execFileSync } = require('child_process');
const { checkConfig } = require('../../scripts/check-config');
const { tempDir } = require('../helpers');

const ROOT = path.join(__dirname, '..', '..');
const EXAMPLE = path.join(ROOT, 'deploy', '.env.example');

// Every setting src/config.js reads, plus NODE_ENV.
function configKeys() {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8');
  return [...new Set([...source.matchAll(/env(?:Int|String)\('([A-Z_]+)'/g)].map((m) => m[1]).concat('NODE_ENV'))].sort();
}

test('.env.example lists every setting, each with a comment, and no PINs', () => {
  const text = fs.readFileSync(EXAMPLE, 'utf8');
  const values = parseEnv(text);
  assert.deepEqual(Object.keys(values).sort(), configKeys());
  assert.equal(values.NODE_ENV, 'production');
  assert.equal(values.DOCTOR_PIN, '');
  assert.equal(values.PHARMACY_PIN, '');
  const lines = text.split(/\r?\n/);
  for (const key of Object.keys(values)) {
    const at = lines.findIndex((l) => l.startsWith(`${key}=`));
    assert.match(lines[at - 1], /^# /, `${key} has a comment right above it`);
  }
});

const PINS = { DOCTOR_PIN: '2468', PHARMACY_PIN: '1357' };
const config = (overrides = {}) => ({
  PORT: 3000,
  DATA_DIR: path.resolve('/e-prescription/data'),
  ARCHIVE_DIR: path.resolve('/e-prescription/data/archive'),
  DEVELOPMENT: false,
  CLINIC_NAME: 'Test Clinic',
  ...PINS,
  ...overrides
});

test('check-config accepts good settings and never echoes the PINs', () => {
  const result = checkConfig(config(), { ...PINS, ARCHIVE_DIR: path.resolve('/e-prescription/data/archive') });
  assert.equal(result.ok, true);
  assert.deepEqual(result.problems, []);
  assert.equal(result.doctorPinSet, true);
  assert.equal(result.pharmacyPinSet, true);
  assert.doesNotMatch(JSON.stringify(result), /2468|1357/);
});

test('check-config reports what would stop the server or file PDFs in the wrong place', () => {
  const result = checkConfig(
    config({ DOCTOR_PIN: '', PHARMACY_PIN: '12', DEVELOPMENT: true, PORT: 70000, DATA_DIR: 'data', ARCHIVE_DIR: 'C:\new' }), // .env line ARCHIVE_DIR="C:\new" reads as C:<line break>ew
    { PORT: '70000' }
  );
  assert.equal(result.ok, false);
  const text = result.problems.join('\n');
  assert.match(text, /DOCTOR_PIN is not set/);
  assert.match(text, /PHARMACY_PIN must be 4 to 32 characters/);
  assert.match(text, /NODE_ENV is "development"/);
  assert.match(text, /PORT must be between 1 and 65535/);
  assert.match(text, /DATA_DIR must be a full path/);
  assert.match(text, /ARCHIVE_DIR contains a line break/);
  assert.match(checkConfig(config(), { PORT: '30OO' }).problems.join(), /PORT must be a number/);
  assert.match(checkConfig(config(), {}).warnings.join(), /ARCHIVE_DIR is not set/);
  assert.match(checkConfig(config({ ARCHIVE_DIR: path.resolve('/no-such-drive-folder/My Drive/x') }), { ARCHIVE_DIR: 'x' }).warnings.join(), /Is Google Drive/);
});

test('check-config reads .env the way the service does (node --env-file)', (t) => {
  const dir = tempDir(t);
  const envFile = path.join(dir, '.env');
  const archive = path.join(dir, 'My Drive', 'e-Prescription');
  fs.mkdirSync(path.dirname(archive));
  fs.writeFileSync(
    envFile,
    fs
      .readFileSync(EXAMPLE, 'utf8')
      .replace(/^DOCTOR_PIN=$/m, 'DOCTOR_PIN=2468')
      .replace(/^PHARMACY_PIN=$/m, 'PHARMACY_PIN=1357')
      .replace(/^DATA_DIR=$/m, `DATA_DIR=${path.join(dir, 'data')}`)
      .replace(/^ARCHIVE_DIR=$/m, `ARCHIVE_DIR=${archive}`)
  );
  const env = { ...process.env };
  for (const key of configKeys()) delete env[key];
  const out = execFileSync(process.execPath, [`--env-file=${envFile}`, 'scripts/check-config.js'], { cwd: ROOT, env }).toString();
  const result = JSON.parse(out);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.port, 3000);
  assert.equal(result.archiveDir, archive, 'a path with spaces, unquoted, is read whole');
  assert.doesNotMatch(out, /2468|1357/);
});
