// Checks the packaged desktop app after `npm run dist` (runs automatically
// after it): the app archive must hold exactly the production dependencies
// (no test tools, no electron-builder), the app's own files, and nothing
// from tests/, docs/, deploy/ or data/. Exits 1 if anything is wrong.
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const asar = require('@electron/asar');

const ROOT = path.join(__dirname, '..');
const pkg = require('../package.json');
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
  'src/fonts/NotoSansSinhala-Bold.ttf',
  'src/fonts/NotoSansTamil-Regular.ttf',
  'src/fonts/NotoSansTamil-Bold.ttf',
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

// The SQLite binary is loaded from outside the archive. It must be a 64-bit
// Windows DLL (even when the installer is built on a Mac) and a Node-API
// module, so the same binary loads in Electron as in Node.
const unpacked = path.join(RESOURCES, 'app.asar.unpacked', 'node_modules', 'better-sqlite3', 'prebuilds', 'win32-x64.node');
if (!fs.existsSync(unpacked)) problems.push(`missing native module: ${unpacked}`);
else {
  const dll = fs.readFileSync(unpacked);
  const pe = dll.length > 0x40 ? dll.readUInt32LE(0x3c) : 0;
  const isWin64 = dll.toString('latin1', 0, 2) === 'MZ' && dll.toString('latin1', pe, pe + 4) === 'PE\0\0' && dll.readUInt16LE(pe + 4) === 0x8664;
  if (!isWin64) problems.push('the native SQLite module is not a 64-bit Windows DLL');
  if (!dll.includes('napi_register_module_v1')) problems.push('the native SQLite module is not a Node-API module');
}

// The app and the installer carry this version and the publisher's name
// (Windows shows them in the file's Properties), not Electron's defaults.
for (const exe of [path.join(ROOT, 'dist', 'win-unpacked', `${pkg.productName}.exe`), path.join(ROOT, 'dist', `${pkg.productName}-Setup-${pkg.version}.exe`)]) {
  const strings = versionStrings(exe);
  if (!strings) problems.push(`no version information in ${path.basename(exe)}`);
  else {
    if (!String(strings.ProductVersion || '').startsWith(pkg.version)) problems.push(`${path.basename(exe)} says version ${strings.ProductVersion}, not ${pkg.version}`);
    if (strings.CompanyName && strings.CompanyName !== pkg.author) problems.push(`${path.basename(exe)} names "${strings.CompanyName}" as the company, not "${pkg.author}"`);
  }
}

// The string table of a Windows .exe's version resource, or null.
function versionStrings(file) {
  if (!fs.existsSync(file)) return null;
  const ResEdit = require('resedit'); // comes with electron-builder
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(file), { ignoreCert: true });
  const [info] = ResEdit.Resource.VersionInfo.fromEntries(ResEdit.NtExecutableResource.from(exe).entries);
  if (!info) return null;
  const [language] = info.getAllLanguagesForStringValues();
  return language ? info.getStringValues(language) : null;
}

if (problems.length) {
  for (const problem of problems) console.error(`PACKAGE PROBLEM: ${problem}`);
  process.exit(1);
}
console.log(
  `Package OK: ${packaged.size} production modules (no dev dependencies), ${files.length} files, fonts, vendor libraries and alert sound present, ` +
    `native SQLite module is a 64-bit Windows Node-API DLL, app and installer are version ${pkg.version} by ${pkg.author}.`
);
