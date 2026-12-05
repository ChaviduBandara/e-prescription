// The oldest Node.js the server runs on. 22.2.0 is the first Node 22 with
// zlib.crc32, which src/png.js uses to check every handwriting PNG; on an
// older Node every handwritten prescription would fail with a server error.
// Keep in step with package.json "engines" and deploy/common.ps1
// $MinNodeVersion (tests/unit/node-version.test.js checks all three).
'use strict';

const MIN_NODE_VERSION = '22.2.0';

const parts = (version) => String(version).replace(/^v/, '').split(/[-+]/)[0].split('.').map((n) => Number.parseInt(n, 10) || 0);

// -> null if `version` is new enough, else a message for the pharmacist.
function nodeVersionProblem(version = process.versions.node) {
  const have = parts(version);
  const need = parts(MIN_NODE_VERSION);
  for (let i = 0; i < need.length; i++) {
    if ((have[i] || 0) > need[i]) return null;
    if ((have[i] || 0) < need[i]) {
      return (
        `e-Prescription needs Node.js ${MIN_NODE_VERSION} or newer; this PC has Node.js ${String(version).replace(/^v/, '')}. ` +
        'Install the current Node.js LTS from nodejs.org, then start e-Prescription again.'
      );
    }
  }
  return null;
}

module.exports = { MIN_NODE_VERSION, nodeVersionProblem };
