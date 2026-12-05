// Phase 8c: the pharmacy window opens maximized, remembers its size and
// place between runs, and always fits inside the screen's work area, so a
// changed or unplugged monitor never leaves it (or its status line) off
// screen. See electron/window-state.js.
'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect, windowMatching, stopApp, windowInfo, workArea, insideArea } = require('./fixtures');

// Within 2 px: window managers may round.
const near = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= 2);

// Inside the work area as it is now (it can shift by a pixel or two, e.g.
// when macOS adjusts the Dock), give or take the same 2 px.
async function fitsScreenNow(app, bounds) {
  const area = await workArea(app);
  const grown = { x: area.x - 2, y: area.y - 2, width: area.width + 4, height: area.height + 4 };
  return insideArea(bounds, grown) || `${JSON.stringify(bounds)} not in ${JSON.stringify(area)}`;
}

async function relaunch(desktop) {
  const app = await desktop.launch();
  await windowMatching(app, /\/pharmacy\/$/);
  await expect.poll(() => windowInfo(app).then((w) => w.visible)).toBe(true);
  return app;
}

test("the window's size and place are remembered, and always fit the screen", async ({ desktop }) => {
  const stateFile = path.join(desktop.localData, 'window-state.json');
  let app = await desktop.launch();
  await desktop.setUp(app);
  await expect.poll(() => windowInfo(app).then((w) => w.maximized)).toBe(true);
  const area = await workArea(app);

  // The pharmacist restores it and puts it somewhere; that is remembered.
  await app.evaluate(() => globalThis.__ePrescriptionTest.pharmacyWindow().unmaximize());
  await expect.poll(() => windowInfo(app).then((w) => w.maximized)).toBe(false);
  // Restored from maximized, it fits the screen too.
  expect(await fitsScreenNow(app, (await windowInfo(app)).bounds)).toBe(true);
  const placed = { x: area.x + 40, y: area.y + 30, width: 900, height: 620 };
  await app.evaluate((_electron, bounds) => globalThis.__ePrescriptionTest.pharmacyWindow().setBounds(bounds), placed);
  await expect.poll(async () => near((await windowInfo(app)).bounds, placed)).toBe(true);
  await stopApp(app);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  expect(saved.maximized).toBe(false);
  expect(near(saved.bounds, placed), JSON.stringify(saved.bounds)).toBe(true);

  // Next run: the same size and place, not maximized.
  app = await relaunch(desktop);
  const restored = await windowInfo(app);
  expect(restored.maximized).toBe(false);
  expect(near(restored.bounds, placed), JSON.stringify(restored.bounds)).toBe(true);
  await stopApp(app);

  // The monitor it was on is gone: it opens inside this screen instead,
  // at the same size.
  fs.writeFileSync(stateFile, JSON.stringify({ bounds: { x: area.x + area.width + 500, y: area.y - 2000, width: 900, height: 620 }, maximized: false }));
  app = await relaunch(desktop);
  const moved = await windowInfo(app);
  expect(moved.maximized).toBe(false);
  expect(await fitsScreenNow(app, moved.bounds)).toBe(true);
  expect([moved.bounds.width, moved.bounds.height]).toEqual([900, 620]);
  await stopApp(app);

  // It was bigger than this screen (a larger monitor before): shrunk to fit.
  // (A window that fills the work area may count as maximized on some systems.)
  fs.writeFileSync(
    stateFile,
    JSON.stringify({ bounds: { x: area.x - 300, y: area.y - 300, width: area.width + 1000, height: area.height + 1000 }, maximized: false })
  );
  app = await relaunch(desktop);
  const shrunk = await windowInfo(app);
  expect(await fitsScreenNow(app, shrunk.bounds)).toBe(true);
  await stopApp(app);

  // Maximized again is remembered as maximized.
  fs.writeFileSync(stateFile, JSON.stringify({ bounds: placed, maximized: true }));
  app = await relaunch(desktop);
  await expect.poll(() => windowInfo(app).then((w) => w.maximized)).toBe(true);
});
