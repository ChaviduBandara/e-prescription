// Phase 8: the server status line at the foot of the pharmacy screen.
'use strict';

const { test, expect } = require('./fixtures');
const { openPharmacy } = require('./helpers');
const { version } = require('../../package.json');

const escape = (s) => s.replace(/\./g, '\\.');

test('the pharmacy screen shows version, uptime, database and archive folder status', async ({ pharmacy }) => {
  await openPharmacy(pharmacy);
  const line = pharmacy.locator('#health-line');
  await expect(line).toHaveText(new RegExp(`^Server ${escape(version)} · running \\d+ (min|h \\d+ min|d \\d+ h) · database OK · archive folder OK$`));
  await expect(line).not.toHaveClass(/health-line--problem/);
  await expect(line).toBeInViewport(); // fully on screen, even below a long queue
});

test('an archive folder problem shows as a warning with what to do', async ({ pharmacy }) => {
  await pharmacy.route('**/health', (route) =>
    route.fulfill({
      json: { status: 'degraded', version, uptimeSeconds: 7500, database: { ok: true }, archive: { writable: false } }
    })
  );
  await openPharmacy(pharmacy);
  const line = pharmacy.locator('#health-line');
  await expect(line).toHaveText(
    `Server ${version} · running 2 h 5 min · database OK · archive folder NOT writable. Check that Google Drive for Desktop is running. Prescriptions still work.`
  );
  await expect(line).toHaveClass(/health-line--problem/);
  await expect(line).toBeInViewport();
});

test('uptime reads in minutes, hours or days', async ({ pharmacy }) => {
  await openPharmacy(pharmacy);
  const formatted = await pharmacy.evaluate(async () => {
    const { formatUptime } = await import('/pharmacy/health-line.js');
    return [0, 90, 3600, 7500, 200000].map(formatUptime);
  });
  expect(formatted).toEqual(['0 min', '1 min', '1 h 0 min', '2 h 5 min', '2 d 7 h']);
});
