// The Windows installer's settings (package.json "build", build/installer.nsh).
// The installer itself is built with `npm run dist` and tested by hand.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const pkg = require('../../package.json');
// The NSIS code without its ; comments.
const nsh = fs
  .readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8')
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith(';'))
  .join('\n');

test('the installer never deletes the user-data folders (prescriptions, database, images)', () => {
  assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false);
  // No NSIS file or folder removal, and no reference to the data folders.
  assert.doesNotMatch(nsh, /\bRMDir\b|^\s*Delete\s|APPDATA/m);
});

test('the firewall rule is for this app, TCP 3000, Private profile only, and removed on uninstall', () => {
  const install = /!macro customInstall([\s\S]*?)!macroend/.exec(nsh)[1];
  const uninstall = /!macro customUnInstall([\s\S]*?)!macroend/.exec(nsh)[1];
  const add = install.split('\n').find((line) => line.includes('add rule'));
  assert.match(add, /program="\$INSTDIR\\e-Prescription\.exe"/);
  assert.match(add, /profile=private /);
  assert.match(add, /protocol=TCP localport=3000/);
  assert.doesNotMatch(install, /public|domain|profile=any/i);
  assert.match(uninstall, /delete rule name="e-Prescription"/);
  assert.equal(pkg.build.nsis.include, 'build/installer.nsh');
  assert.equal(pkg.build.nsis.perMachine, true, 'runs as administrator, so it can add the rule');
});

test('the package holds the app and production dependencies only, with no rebuild', () => {
  assert.equal(pkg.build.npmRebuild, false, 'better-sqlite3 ships a Node-API binary that Electron loads as is');
  for (const pattern of pkg.build.files) assert.doesNotMatch(pattern, /^(tests|docs|deploy|data|dist)\b/);
  assert.ok(pkg.devDependencies.electron && !pkg.dependencies.electron, 'Electron is supplied by the builder, not packaged as a module');
  assert.ok(pkg.devDependencies['electron-builder'] && !pkg.dependencies['electron-builder']);
  assert.equal(pkg.main, 'electron/main.js');
  assert.match(pkg.scripts.dist, /node scripts\/check-package\.js/);
});
