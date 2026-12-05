// Phase 8: the PowerShell install scripts in deploy/. They cannot be run
// for real in a test (they install a service and a firewall rule), so this
// checks them with Windows PowerShell 5.1 itself, the version the pharmacy
// PC has: every script parses, and the shared helpers in common.ps1 work.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { tempDir } = require('../helpers');

const ROOT = path.join(__dirname, '..', '..');
const DEPLOY = path.join(ROOT, 'deploy');
const SCRIPTS = fs.readdirSync(DEPLOY).filter((f) => f.endsWith('.ps1'));
const windows = process.platform === 'win32';

// Runs a Windows PowerShell 5.1 command and returns its output.
function powershell(command) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
    cwd: ROOT,
    encoding: 'utf8'
  });
}
const quote = (s) => `'${s.replace(/'/g, "''")}'`;

test('deploy has install, uninstall, backup and their shared helpers', () => {
  assert.deepEqual(SCRIPTS.sort(), ['backup.ps1', 'common.ps1', 'install.ps1', 'uninstall.ps1']);
});

test('the scripts are plain ASCII (PowerShell 5.1 misreads other characters in files without a BOM)', () => {
  for (const name of SCRIPTS) {
    const text = fs.readFileSync(path.join(DEPLOY, name), 'utf8');
    const bad = [...text].findIndex((ch) => ch.charCodeAt(0) > 0x7e || (ch.charCodeAt(0) < 0x20 && !'\r\n\t'.includes(ch)));
    assert.equal(bad, -1, `${name}: non-ASCII character near "${text.slice(Math.max(0, bad - 20), bad + 5)}"`);
  }
});

test('the scripts follow the deployment rules', () => {
  const read = (name) => fs.readFileSync(path.join(DEPLOY, name), 'utf8');
  for (const name of SCRIPTS.filter((n) => n !== 'common.ps1')) {
    assert.match(read(name), /^#Requires -Version 5\.1$/m, `${name} needs PowerShell 5.1`);
    assert.match(read(name), /\$ErrorActionPreference = 'Stop'/, `${name} stops on errors`);
  }
  // The full Node.js version is checked, not only the major number.
  assert.match(read('common.ps1'), /^\$MinNodeVersion = \[version\]'\d+\.\d+\.\d+'$/m);
  assert.doesNotMatch(read('common.ps1'), /MinNodeMajor/);
  const install = read('install.ps1');
  assert.match(install, /^#Requires -RunAsAdministrator$/m);
  assert.match(install, /New-NetFirewallRule[\s\S]*?-Profile Private \|/, 'the firewall rule is for Private networks only');
  assert.doesNotMatch(install, /-Profile (Any|Public|Domain)/);
  assert.match(install, /'ci', '--omit=dev'/);
  assert.match(install, /'AppParameters', '--env-file=\.env server\.js'/, 'the service reads .env');
  assert.match(install, /'AppStopMethodConsole', '15000'/, 'room for the 10 s graceful shutdown');
  // Nothing deletes data, archives or the database; no downloads of code.
  for (const name of SCRIPTS) {
    const text = read(name);
    assert.doesNotMatch(text, /Remove-Item|\brmdir\b|\bdel\b|Invoke-Expression|\biex\b|Invoke-WebRequest|DownloadFile|Start-BitsTransfer/i, name);
    assert.doesNotMatch(text, /[A-Z]:\\(?!\.\.\.)/, `${name}: no hard-coded drive paths`);
  }
});

test('every script parses in Windows PowerShell 5.1', { skip: !windows && 'needs Windows PowerShell' }, () => {
  const files = SCRIPTS.map((name) => quote(path.join(DEPLOY, name))).join(',');
  const out = powershell(`
    $problems = @()
    foreach ($file in @(${files})) {
      $errors = $null
      [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$errors) | Out-Null
      foreach ($e in $errors) { $problems += "$(Split-Path -Leaf $file):$($e.Extent.StartLineNumber): $($e.Message)" }
    }
    if ($PSVersionTable.PSVersion.Major -ne 5) { $problems += "expected Windows PowerShell 5, got $($PSVersionTable.PSVersion)" }
    $problems -join [Environment]::NewLine`);
  assert.equal(out.trim(), '');
});

test('Set-EnvValue changes one setting, keeps the rest, and Node reads the result', { skip: !windows && 'needs Windows PowerShell' }, (t) => {
  const dir = tempDir(t);
  const envFile = path.join(dir, '.env');
  fs.copyFileSync(path.join(DEPLOY, '.env.example'), envFile);
  powershell(`
    . ${quote(path.join(DEPLOY, 'common.ps1'))}
    Set-EnvValue -Path ${quote(envFile)} -Name 'DOCTOR_PIN' -Value '2468'
    Set-EnvValue -Path ${quote(envFile)} -Name 'PHARMACY_PIN' -Value '1357'
    Set-EnvValue -Path ${quote(envFile)} -Name 'DOCTOR_PIN' -Value '8642'
    Set-EnvValue -Path ${quote(envFile)} -Name 'EXTRA_SETTING' -Value 'added'`);

  const bytes = fs.readFileSync(envFile);
  assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'no byte-order mark');
  const text = bytes.toString('utf8');
  const example = fs.readFileSync(path.join(DEPLOY, '.env.example'), 'utf8');
  const commentLines = (s) => s.split(/\r?\n/).filter((l) => l.startsWith('#'));
  assert.deepEqual(commentLines(text), commentLines(example), 'every comment kept');
  assert.equal(text.match(/^DOCTOR_PIN=/gm).length, 1, 'replaced, not added twice');
  assert.match(text, /^EXTRA_SETTING=added$/m);

  const env = { ...process.env };
  delete env.DOCTOR_PIN;
  delete env.PHARMACY_PIN;
  const read = execFileSync(process.execPath, [`--env-file=${envFile}`, '-p', 'JSON.stringify([process.env.DOCTOR_PIN, process.env.PHARMACY_PIN])'], {
    env,
    encoding: 'utf8'
  });
  assert.deepEqual(JSON.parse(read), ['8642', '1357']);
});

test('Get-AppSettings reads .env through Node and never returns the PINs', { skip: !windows && 'needs Windows PowerShell' }, (t) => {
  const dir = tempDir(t);
  const envFile = path.join(dir, '.env');
  fs.writeFileSync(envFile, `NODE_ENV=production\nPORT=3456\nDATA_DIR=${path.join(dir, 'data')}\nDOCTOR_PIN=2468\nPHARMACY_PIN=1357\n`);
  const out = powershell(`
    . ${quote(path.join(DEPLOY, 'common.ps1'))}
    $EnvFile = ${quote(envFile)}
    Get-AppSettings -NodePath (Get-NodePath) | ConvertTo-Json -Depth 3`);
  const settings = JSON.parse(out);
  assert.equal(settings.ok, true, JSON.stringify(settings.problems));
  assert.equal(settings.port, 3456);
  assert.equal(settings.doctorPinSet, true);
  assert.doesNotMatch(out, /2468|1357/);
});

test('Get-NodeVersionProblem checks the full Node.js version (22.2.0 or newer)', { skip: !windows && 'needs Windows PowerShell' }, () => {
  const versions = ['v22.1.0', 'v20.18.0', 'v22.0.0', 'v22.2.0', 'v22.12.0', 'v24.11.1', 'v22.12.0-nightly20250101', 'not a version'];
  const out = powershell(`
    . ${quote(path.join(DEPLOY, 'common.ps1'))}
    @(${versions.map(quote).join(',')}) | ForEach-Object {
      $problem = Get-NodeVersionProblem -Version $_
      if ($problem) { $problem } else { 'OK' }
    } | ConvertTo-Json`);
  const answers = Object.fromEntries(versions.map((v, i) => [v, JSON.parse(out)[i]]));
  for (const old of ['v22.1.0', 'v20.18.0', 'v22.0.0']) assert.match(answers[old], /too old: e-Prescription needs 22\.2\.0 or newer/, old);
  for (const ok of ['v22.2.0', 'v22.12.0', 'v24.11.1', 'v22.12.0-nightly20250101']) assert.equal(answers[ok], 'OK', ok);
  assert.match(answers['not a version'], /could not be read/);
});
