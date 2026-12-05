// Phase 8c: the server needs Node.js 22.2 or newer (src/node-version.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { MIN_NODE_VERSION, nodeVersionProblem } = require('../../src/node-version');

const ROOT = path.join(__dirname, '..', '..');

test('Node.js older than 22.2.0 is refused with a clear message', () => {
  for (const old of ['22.1.0', 'v22.1.0', '22.0.0', '20.18.0', '18.20.4']) {
    const problem = nodeVersionProblem(old);
    assert.match(problem, /needs Node\.js 22\.2\.0 or newer; this PC has Node\.js /, old);
    assert.match(problem, new RegExp(old.replace(/^v/, '').replace(/\./g, '\\.')));
  }
});

test('Node.js 22.2.0 and newer is accepted, including pre-release builds', () => {
  for (const ok of ['22.2.0', 'v22.2.0', '22.12.0', '23.0.0', '24.11.1', '26.7.0', '22.12.0-nightly20250101', '25.0.0-pre']) {
    assert.equal(nodeVersionProblem(ok), null, ok);
  }
});

test('the Node.js this test runs on is supported (so the suite itself proves the server can run)', () => {
  assert.equal(nodeVersionProblem(), null);
});

test('package.json engines, src/node-version.js and deploy/common.ps1 agree on the minimum', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const [major, minor] = MIN_NODE_VERSION.split('.');
  assert.equal(pkg.engines.node, `>=${major}.${minor}`);
  assert.equal(lock.packages[''].engines.node, pkg.engines.node, 'package-lock.json is in step');
  const common = fs.readFileSync(path.join(ROOT, 'deploy', 'common.ps1'), 'utf8');
  assert.match(common, new RegExp(`^\\$MinNodeVersion = \\[version\\]'${MIN_NODE_VERSION.replace(/\./g, '\\.')}'$`, 'm'));
});
