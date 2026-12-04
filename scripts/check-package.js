// Checks the packaged desktop app after `npm run dist` (runs automatically
// after it): the app archive must hold exactly the production dependencies
// (no test tools, no electron-builder), the app's own files, and nothing
// from tests/, docs/, deploy/ or data/. Exits 1 if anything is wrong.
'use strict';

const path = require('path');
const { execSync } = require('child_process');
const asar = require('@electron/asar');

const ROOT = path.join(__dirname, '..');
const RESOURCES = path.join(ROOT, 'dist', 'win-unpacked', 'resources');
const ALLOWED_TOP = new Set(['package.json', 'server.js', 'src', 'public', 'electron', 'scripts', 'node_modules']);
const NEEDED = [
  'electron/main.js',
  'electron/assets/icon.png',
  'electron/ui/connect.html',
  'public/pharmacy/index.html',
  'public/doctor/index.html',
  'public/shared/alert.wav',
  'public/vendor/signature_pad.umd.min.js',
  'public/vendor/socket.io.min.js',
  'src/fonts/NotoSansSinhala-Regular.ttf',
  'src/fonts/NotoSansTamil-Regular.ttf',
  'scripts/backup.js',
  'scripts/check-config.js'
];

const files = asar.listPackage(path.join(RESOURCES, 'app.asar')).map((f) => f.split(path.sep).join('/').replace(/^\//, ''));
const problems = [];

const packaged = new Set();
for (const file of files) {
  // "@scope" on its own is just the folder holding scoped packages.
  const match = /^node_modules\/(@[^/]+\/[^/]+|[^@/][^/]*)/.exec(file);
  if (match) packaged.add(match[1]);
}
const production = new Set(
  execSync('npm ls --omit=dev --all --parseable', { cwd: ROOT, encoding: 'utf8' })
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((p) => p.split(path.sep).join('/').split('node_modules/').pop())
);
for (const name of packaged) if (!production.has(name)) problems.push(`packaged but not a production dependency: ${name}`);
for (const name of production) if (!packaged.has(name)) problems.push(`production dependency missing from the package: ${name}`);

for (const top of new Set(files.map((f) => f.split('/')[0]))) {
  if (!ALLOWED_TOP.has(top)) problems.push(`unexpected file or folder in the package: ${top}`);
}
for (const file of NEEDED) if (!files.includes(file)) problems.push(`missing from the package: ${file}`);
const scripts = files.filter((f) => /^scripts\/[^/]+$/.test(f));
for (const file of scripts) if (!['scripts/backup.js', 'scripts/check-config.js'].includes(file)) problems.push(`unexpected script: ${file}`);

// The SQLite binary is loaded from outside the archive.
const unpacked = path.join(RESOURCES, 'app.asar.unpacked', 'node_modules', 'better-sqlite3', 'prebuilds', 'win32-x64.node');
if (!require('fs').existsSync(unpacked)) problems.push(`missing native module: ${unpacked}`);

if (problems.length) {
  for (const problem of problems) console.error(`PACKAGE PROBLEM: ${problem}`);
  process.exit(1);
}
console.log(`Package OK: ${packaged.size} production modules (no dev dependencies), ${files.length} files, app files and native SQLite module present.`);
