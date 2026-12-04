// The desktop app's settings file and checks (electron/settings.js), with a
// fake cipher standing in for Windows DPAPI.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  loadSettings,
  saveSettings,
  validateSettings,
  suggestArchiveDir,
  samePin,
  rotateSessionSecret
} = require('../../electron/settings');
const { tempDir } = require('../helpers');

// Reversible but not plain: the stored text never contains the PIN.
const fakeCipher = {
  encrypt: async (text) => Buffer.from(`sealed:${text}`).toString('base64').split('').reverse().join(''),
  decrypt: async (stored) => ({
    text: Buffer.from(stored.split('').reverse().join(''), 'base64').toString().replace(/^sealed:/, ''),
    reEncrypt: false
  })
};

const good = (overrides = {}) => ({
  clinicName: 'Test Clinic',
  archiveDir: path.resolve('/clinic-drive/My Drive/e-Prescription'),
  port: 3000,
  doctorAddress: '192.168.1.20',
  pins: { doctor: '2468', pharmacy: '1357' },
  ...overrides
});
const dataDir = path.resolve('/clinic-app/data');

test('settings round-trip; PINs are stored only through the cipher', async (t) => {
  const file = path.join(tempDir(t), 'user', 'settings.json');
  assert.equal(await loadSettings(file, fakeCipher), null, 'no file: first run');
  await saveSettings(file, good(), fakeCipher);
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(!text.includes('2468') && !text.includes('1357'), 'no PIN as plain text');
  const loaded = await loadSettings(file, fakeCipher);
  assert.deepEqual(loaded, { ...good(), reEncrypt: false });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['settings.json'], 'no temp file left');
});

test('a damaged settings file is reported, never treated as first run', async (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  fs.writeFileSync(file, '{"clinicName": "Test', 'utf8');
  await assert.rejects(loadSettings(file, fakeCipher), SyntaxError);
});

test('validateSettings accepts good settings', () => {
  assert.deepEqual(validateSettings(good(), { dataDir }).problems, []);
});

for (const [name, settings, typedAgain, message] of [
  ['a short PIN', good({ pins: { doctor: '12', pharmacy: '1357' } }), undefined, 'The doctor PIN must be 4 to 32 characters.'],
  ['a missing PIN', good({ pins: { doctor: '2468', pharmacy: '' } }), undefined, 'The pharmacy PIN is not set.'],
  ['equal PINs', good({ pins: { doctor: '1357', pharmacy: '1357' } }), undefined, 'The doctor PIN and the pharmacy PIN must be different.'],
  ['doctor PINs typed differently', good(), { doctor: '2469', pharmacy: '1357' }, 'The two doctor PINs you typed are different.'],
  ['pharmacy PINs typed differently', good(), { doctor: '2468', pharmacy: '1358' }, 'The two pharmacy PINs you typed are different.'],
  ['no clinic name', good({ clinicName: '  ' }), undefined, 'Enter the clinic name.'],
  ['a two-line clinic name', good({ clinicName: 'Test\nClinic' }), undefined, 'The clinic name must be one line of at most 100 characters.'],
  ['no archive folder', good({ archiveDir: '' }), undefined, 'Choose the archive folder.'],
  ['a relative archive folder', good({ archiveDir: 'My Drive' }), undefined, 'The archive folder must be a full path such as C:\\..., not "My Drive".'],
  ['an archive folder with a line break', good({ archiveDir: 'C:\\x\ny' }), undefined, 'The archive folder contains a line break or tab.']
]) {
  test(`validateSettings refuses ${name}`, () => {
    const { problems } = validateSettings(settings, { dataDir, typedAgain: typedAgain || settings.pins });
    assert.ok(problems.includes(message), `${JSON.stringify(problems)} should include ${message}`);
  });
}

test('validateSettings warns when the archive folder has no parent yet (Drive not set up)', () => {
  const { problems, warnings } = validateSettings(good({ archiveDir: path.resolve('/no-such-drive-folder/e-Prescription') }), { dataDir });
  assert.deepEqual(problems, []);
  assert.match(warnings.join(' '), /Is Google Drive for Desktop installed and signed in\?/);
});

test("suggestArchiveDir prefers the profile's My Drive, then G:, else nothing", () => {
  const home = path.resolve('/Users/Pharmacy');
  const mirror = path.join(home, 'My Drive');
  assert.equal(suggestArchiveDir({ home, exists: (p) => p === mirror }), path.join(mirror, 'e-Prescription'));
  assert.equal(suggestArchiveDir({ home, exists: (p) => p === 'G:\\My Drive' }), path.join('G:\\My Drive', 'e-Prescription'));
  assert.equal(suggestArchiveDir({ home, exists: () => false }), '');
});

test('samePin compares exactly', () => {
  assert.equal(samePin('1357', '1357'), true);
  assert.equal(samePin('1358', '1357'), false);
  assert.equal(samePin('', '1357'), false);
  assert.equal(samePin(undefined, '1357'), false);
});

test('rotateSessionSecret replaces the login secret with a new random one', (t) => {
  const dir = path.join(tempDir(t), 'data');
  rotateSessionSecret(dir);
  const first = fs.readFileSync(path.join(dir, 'session-secret'), 'utf8');
  rotateSessionSecret(dir);
  const second = fs.readFileSync(path.join(dir, 'session-secret'), 'utf8');
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.notEqual(first, second);
  assert.deepEqual(fs.readdirSync(dir), ['session-secret']);
});
