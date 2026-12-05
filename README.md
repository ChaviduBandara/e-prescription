# e-Prescription System

Local-network handoff between a doctor's tablet and a pharmacy PC for one
channeling center. Full requirements: [`docs/SPEC.md`](docs/SPEC.md). Working
agreements and hard rules: [`CLAUDE.md`](CLAUDE.md).

## Setup

Requires Node.js 22.2 or newer (`src/node-version.js`: `node server.js`
stops with a clear message on an older one). **Installing on the pharmacy PC:** follow
[docs/INSTALL.md](docs/INSTALL.md) (deploy scripts, see "Deployment as a Windows service" below; the desktop app is described under "Desktop app").

```
npm install
npx playwright install chromium webkit   # once, for the e2e tests
```

`postinstall` copies `signature_pad` and the Socket.IO browser client into
`public/vendor/` so the app never loads a library from a CDN.

The e2e tests start their own server on a free port with a throwaway
`DATA_DIR` and `ARCHIVE_DIR` in the OS temp folder, so they never touch
`data/`. When the run ends, `tests/e2e/global-teardown.js` tells that server
(`tests/e2e/web-server.js`) to close and delete the temp folder, so no data
or server process is left behind. Use the `doctor` (1024x1366, touch) and
`pharmacy` (1366x768) pages from `tests/e2e/fixtures.js` in new specs.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Start the server with nodemon on `PORT` (default 3000), in development mode (`nodemon.json` sets `NODE_ENV=development`, which allows the default PINs) |
| `npm start` | Start the server. Needs `DOCTOR_PIN` and `PHARMACY_PIN` |
| `node --env-file=.env server.js` | Start the server with the settings in `.env`, as the Windows service does |
| `npm run dist` | Build the Windows installer `dist\e-Prescription-Setup-<version>.exe`, then check the package (`scripts/check-package.js`) |
| `npm run app` | Start the desktop app (Electron): the server inside the app, the pharmacy screen in its window, a tray icon. Uses your real `%APPDATA%\e-Prescription` folder |
| `npm test` | Unit + integration tests (`node:test`) |
| `npm run test:e2e` | End-to-end tests (Playwright, Chromium + WebKit) and the desktop app tests (Playwright `electron` project) |
| `npm run test:all` | Everything — must pass before any phase is done |
| `node scripts/walkthrough.js` | Screenshots of one full clinic session (desktop app, iPad-sized doctor screen, 1366x768 pharmacy) into `docs/screenshots/`, with made-up data |

## Configuration

Read from environment variables in `src/config.js`. Everything has a
default except the PINs, which only have one in development mode:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATA_DIR` | `./data` | SQLite database (`e-prescription.db`) and handwriting PNGs (`images/<prescription id>.png`, max 3 MB each). Back up the whole folder. |
| `ARCHIVE_DIR` | `./data/archive` | Where session PDFs are written (point this at the Google Drive for Desktop sync folder in production) |
| `DOCTOR_PIN` | none (`1234` in development mode only) | PIN for the doctor screen, 4–32 characters. **Required**: without it the server refuses to start, so no screen is ever left open on the WiFi. |
| `PHARMACY_PIN` | none (`5678` in development mode only) | PIN for the pharmacy screen. Required, and must differ from `DOCTOR_PIN`. |
| `CLINIC_NAME` | `Channeling Center` | Printed at the top of every archive PDF |
| `SESSION_SECRET` | random, kept in `DATA_DIR/session-secret` | Signs the login cookies. Optional; leave unset to use the generated file. |

## Layout

```
server.js        Express + Socket.IO entry point
src/             config, db, ids, sessions, prescriptions, validation, png (handwriting checks), auth (PIN login), archive (session PDF), pdf-text (Sinhala/Tamil/Latin text in the PDF), health (GET /health), socket (events), api (REST)
src/fonts/       Noto Sans Sinhala and Noto Sans Tamil for the archive PDF (SIL Open Font License, see src/fonts/README.md)
public/doctor/   doctor screen (pad.js: handwriting canvas; portrait only, see below)
public/pharmacy/ pharmacist screen (alerts.js: Start receiving, sound, notice; end-session.js; image-view.js: handwriting loading/error states; health-line.js: server status line; presence.js: doctor presence and the address-changed warning)
public/shared/   CSS, client.js helpers, auth.js (PIN screen), alert.wav (regenerate: node scripts/make-alert-sound.js)
public/vendor/   signature_pad, socket.io client (served locally, regenerated on install)
electron/        desktop app (main.js: tray, windows, IPC; server-host.js runs server.js inside the app; settings.js; security.js; power.js; network.js and qr.js: the iPad address and QR code; backups.js; migrate-data.js; window-state.js: the pharmacy window's size and place; ui/: setup, Settings, connect and error pages; assets/: icons, regenerate with node scripts/make-icons.js)
build/           installer.nsh (installer firewall rule)
deploy/          Windows service install (the alternative to the desktop app): install.ps1, uninstall.ps1, backup.ps1, common.ps1, .env.example
scripts/         check-config.js (used by install.ps1 and the desktop app's setup), backup.js (used by backup.ps1), copy-vendor.js, make-alert-sound.js, make-icons.js, check-package.js (after npm run dist), walkthrough.js (docs/screenshots)
docs/            SPEC.md (requirements), INSTALL.md (installation guide), HANDOVER.md (for the clinic staff), RELEASE-NOTES.md, screenshots/
tests/server-process.js  runs `node server.js` as a separate process, to kill it hard and restart it
tests/e2e/web-server.js, global-teardown.js  the e2e run's server, and its clean-up
tests/unit/      node:test
tests/integration/  node:test with socket.io-client
tests/e2e/       Playwright specs
tests/electron/  Playwright specs for the desktop app (each in a temp user-data folder on a free port)
data/            database, images, test archive (gitignored)
logs/            service.log on the pharmacy PC (gitignored)
```

## Handwriting pad: portrait only

The handwriting canvas is sized once, in portrait, and never resized while it
holds a drawing. If the iPad is rotated (or the browser is made narrower,
e.g. Split View), the pad is covered by "Rotate back to portrait to
continue." and Send is refused until it is upright again; the drawing is
kept exactly as it was. Typed prescriptions work in any orientation.
signature_pad is pinned to 5.1.7 because `public/doctor/pad.js` draws the
final segment of each stroke that this version leaves out. Before upgrading
it, run `npx playwright test tests/e2e/pad-marks.spec.js tests/e2e/pad-rotation.spec.js`.

## Handwriting on the pharmacy screen: never blank

A handwritten card shows "Loading prescription image…" until the PNG has
decoded, then the image. If it fails it shows "Image failed to load" with a
Retry button, and every failed image is retried automatically when the
connection to the server comes back. See `public/pharmacy/image-view.js` and
`tests/e2e/pharmacy-image.spec.js`.

## Pharmacy screen: daily use

- **Start receiving.** Browsers block sound until the page is clicked, so
  after every page load the pharmacist taps **Start receiving** once. This
  turns on the alert chime (`public/shared/alert.wav`) and shows the queue.
- **New prescriptions** play the chime and show a blue strip under the top
  bar. It stays until it is clicked (or OK is pressed) and counts any that
  arrived meanwhile.
- **Dispensed** on a card moves it to the Dispensed section. The doctor's
  list shows it as Dispensed within a second.
- **End Session** (top right) asks for confirmation, warns if any are not
  marked Dispensed, then closes the session. Both screens go back to their
  start state; prescriptions stay in the database. The session is archived
  as a PDF (see below).
- **Connection.** Both screens show Connected / Reconnecting… at the top
  right, and a red strip while the connection is down. They reload the
  session and queue on their own when it comes back.

## PIN protection

Each screen opens on a PIN screen. The right PIN (`DOCTOR_PIN` or
`PHARMACY_PIN`) sets a signed, httpOnly cookie for that role, valid for
24 hours, so a tablet or PC asks again once a day. There are no user accounts.

- Every `/api` route except login needs a doctor or pharmacy login. Both
  roles can read the session and queue.
- Every Socket.IO connection needs one too. The doctor can only start
  sessions and send prescriptions; the pharmacy can only mark Dispensed
  and end sessions.
- 5 wrong PINs lock that role out on that device (IP address) for 1 minute.
- 20 wrong PINs for one role within 10 minutes, from any devices, lock that
  role out on every device for 5 minutes ("Too many wrong PINs for this
  screen"), even with the right PIN. The other screen is not affected. This
  stops guessing from a device that keeps changing its IP address. The
  server logs a warning when it happens.
- The per-device table forgets devices after 10 quiet minutes and holds at
  most 1000, so it cannot grow without limit.
- Changing a PIN (and restarting the server) logs that role out everywhere.
  So does deleting `DATA_DIR/session-secret`.

## Session archive (PDF)

When the pharmacist ends a session, the server writes one PDF to
`ARCHIVE_DIR` named `YYYY-MM-DD_session-<id>.pdf` (the date the session
started). It holds the clinic name, the session's start and end times, then
every prescription in arrival order: ID, patient ref, sent and dispensed
times, and the typed lines or the handwriting image as drawn (scaled to the
page width, never stretched, always on the same page as its ID).

- The PDF is written to a hidden `.…partial` file in the same folder, flushed
  to disk and then renamed, so Google Drive never syncs a half-written file.
- An existing file is never overwritten; a clash (e.g. after starting a new
  database) gets `_2`, `_3` … added. A session always makes the same PDF
  bytes (it is dated by the session, not the clock), so if the server died
  after writing the file but before recording it, the identical file already
  there is recorded instead of writing a `_2` copy.
- **Sinhala and Tamil.** Typed text, patient refs and the clinic name are
  printed per run of text: Latin in Helvetica, Sinhala and Tamil in the
  bundled Noto Sans fonts (`src/fonts/`, nothing downloaded). Shaping is done
  by pdfkit's fontkit, checked by rendering sample pages:
  - Tamil, and Sinhala vowel signs, conjuncts, yansaya and rakaransaya
    (ශ්‍රී, ක්‍ර, ප්‍ර) print correctly. fontkit gives some Sinhala mark
    glyphs their own width, leaving a gap after ක්‍ර, ශ්‍රී …;
    `src/pdf-text.js` gives marks zero width as browsers (HarfBuzz) do, for
    the Sinhala fonts only.
  - **Known limit:** the repaya form (ර් + ZWJ + consonant, as in ධර්‍ම) is
    not formed; it prints as ර් followed by the consonant (ධර්ම), which reads
    the same.
  - A character none of the fonts can print (emoji, arrows, Chinese …) is
    printed as a red `?` and the prescription gets a red line naming it, e.g.
    "Some characters could not be printed (shown as ?): U+2192 … Check
    RX-… in the e-Prescription system." Nothing is dropped silently.
- If the folder cannot be written (Drive not running, disk full, …) the
  session still closes and nothing is lost. The pharmacy screen shows a
  yellow warning, and the server retries after 5 s, 10 s, 20 s … up to every
  5 minutes until it works. Sessions left without a PDF (e.g. the PC was
  switched off) are archived when the server next starts.
- The pharmacy's "session ended" message names the archive file.

## Surviving a clinic day (WiFi drops, restarts, crashes)

- **No double sends.** Each tap on Send gets a random request ID. Until the
  server confirms, the doctor's form is locked and shows "NOT sent yet" or
  "No reply yet". The page sends the same prescription and ID again after a
  timeout or as soon as the connection is back. The server stores the ID
  (`request_id`, unique) and answers a repeat with the prescription it
  already saved, so nothing is saved or announced twice.
- **A waiting send survives a reload.** Until the server replies, the send
  (exact payload, handwriting PNG and request ID) is kept in the tab's
  `sessionStorage`. If the page is reloaded it is put back in the form, the
  drawing redrawn at the same size, and sent again with the same ID; it is
  removed from storage as soon as the server replies. If the tablet cannot
  store it (storage full), the status says the send will be lost on reload.
  Closing the tab drops it; the list shows what was really saved.
- **A late send never lands in the wrong session.** The tablet sends the ID
  of the session it was in. If that session has ended by the time the send
  arrives, the server refuses it ("The session ended before this was sent.
  Start a new session and send again.") and the prescription stays filled in
  on the tablet, also after Start Session, to be sent in the new session.
- **Resync.** Both screens reload the open session and queue on every
  reconnect. The pharmacy announces prescriptions it only learns about
  through that reload, like live ones.
- **Dead connections are noticed in about 15 s** (Socket.IO ping every 10 s,
  5 s to answer), and a reconnect attempt that hangs is retried after 5 s.
- **Stopping.** Ctrl+C, SIGTERM or a Windows service stop (NSSM sends
  Ctrl+C; keep its default stop method) closes the connections, lets a PDF
  being written finish, closes the database and exits. It exits anyway after
  10 s.
- **After a crash or power cut** the server starts on the same data: SQLite
  (WAL, `synchronous=FULL`) recovers committed prescriptions, the open
  session carries on, logins stay valid, half-written `.partial` PDFs are
  removed, and sessions closed without a PDF are archived.

## Desktop app (Electron)

`electron/` packages the pharmacy side as a Windows desktop app, the main
way to install (guide: [docs/INSTALL.md](docs/INSTALL.md) part A). It reuses
everything: `server.js` runs inside the app's main process
(`electron/server-host.js` calls `start()`), and the window shows the same
`/pharmacy/` page from `http://localhost:<port>`. Nothing in `public/` is
duplicated.

- **Files**, never in the install folder, so reinstalling or updating never
  touches prescriptions:
  - `%APPDATA%\e-Prescription\settings.json`: clinic name, archive folder,
    port, the address the iPad last connected through, and both PINs
    **encrypted with Electron safeStorage / Windows DPAPI**.
  - `%LOCALAPPDATA%\e-Prescription\`: `data\` (database, handwriting images,
    session-secret), `logs\app.log` (rotated at 5 MB), `backup-state.json`
    and `window-state.json`. Local, not roaming, because a roaming profile can
    copy a live SQLite database at sign-out. A `data\` folder left in
    `%APPDATA%` by an earlier version is moved once at startup, before the
    server opens it (`electron/migrate-data.js`: copy, compare every file's
    size and SHA-256, rename into place, and only then remove the old
    folder; on any failure the old folder stays as it was, and the app does
    not start on the empty new folder: it shows the error window below).
- **First run:** a setup window asks for both PINs (each twice, hidden), the
  clinic name and the archive folder (suggests `My Drive\e-Prescription`
  when Google Drive's folder exists). It uses the same checks as
  `scripts/check-config.js` and `pinProblems`. Its last step opens the QR
  code window. Setup appears **only** when there is no settings file at
  all, never after a failed start, so the saved PINs are never replaced.
- **When it cannot start** (the data folder cannot be moved, the settings
  file cannot be read, the port is taken, the database cannot be opened, or
  anything unexpected) the app shows an error window: what went wrong,
  what is safe ("Your prescriptions are not lost: ...", with the folder they
  are in), **Try again** (runs the whole start-up again) and **Quit**. Tray
  Open and Settings show that window too. Tested in
  `tests/electron/startup-errors.spec.js`.
- **Pharmacy window** (`electron/window-state.js`): opens maximized, so the
  status line at the bottom is never under the taskbar (a 1366x768 window
  plus its title bar does not fit on a 1366x768 PC). Its size, place and
  whether it was maximized are remembered between runs, but it is always
  fitted inside the primary screen's work area: at start, when restored
  from maximized, and when a monitor is unplugged or changed.
- **Tray:** closing the window only hides it; the server keeps running. Tray
  menu: Open, Connect doctor's iPad, Settings, Back up now, Quit. Quit warns
  that the iPad cannot send until the app is started again, then shuts the
  server down cleanly (connections, any PDF being written, the database).
  While a clinic session is open the app keeps Windows from sleeping. The
  installed app starts at Windows sign-in.
- **Connect doctor's iPad** (`electron/ui/connect.*`, `electron/qr.js`,
  `electron/network.js`): a QR code of `http://<this PC>:<port>/doctor/`
  with the same URL as text and the Add to Home Screen steps. The QR code
  holds the URL only, never a PIN or login. It hides after 2 minutes or as
  soon as a doctor screen connects. Addresses come from
  `os.networkInterfaces()`, skipping virtual adapters (Hyper-V, WSL, VPNs,
  VirtualBox, VMware, Docker) and link-local addresses, private LAN ranges
  first; with more than one left the pharmacist picks. The address a doctor
  screen actually used (its `Host` header) is remembered in settings.
  `.local` names (mDNS) are not used: Windows' own mDNS answers for the PC
  name with every adapter's address, virtual ones included, so an iPad could
  get an unreachable one, and it could not be tested from another device.
- **Doctor presence:** the server tells pharmacy screens
  `presence:doctor { connected }` (`public/pharmacy/presence.js`: "Doctor's
  iPad connected / not connected"; this works in the service install too).
  In the desktop app, when this PC no longer has the address the iPad
  connected through, pharmacy screens get `desktop:status { addressChanged }`
  and show "This PC's address changed. The doctor's iPad must reconnect"
  with a button that opens the QR code (`desktop:open-connect`).
- **Backups** (`electron/backups.js`): after every End Session and with Back
  up now, using `scripts/backup.js` into `<archive folder>\backups`. The
  newest 30 `data-YYYY-MM-DD_HHMMSS` folders are kept; nothing else there is
  ever removed. Settings shows the last backup time (or failure). A missing
  archive folder fails the backup; it is never created there.
- **Settings** opens only with the pharmacy PIN. A new PIN replaces the
  login secret and restarts the server, so every screen (iPad included)
  must log in again: the lost-tablet procedure.
- **One server only:** a second launch focuses the first window and exits.
  If the port is taken (for example by the Windows service below) the app
  starts no server and says which one to stop.
- **Security:** windows run with `contextIsolation`, `sandbox` and no Node.js;
  they may only load this app's localhost server or its own `electron/ui/`
  pages; new windows and permission requests are refused. The pharmacy
  window has no preload; the app's own pages get only the calls in
  `electron/preload-ui.js`.
- **Installer:** `npm run dist` builds `dist\e-Prescription-Setup-<version>.exe`
  (electron-builder, NSIS, x64), then `scripts/check-package.js` checks the
  package holds exactly the production dependencies (no dev tools), the
  app's files, fonts (regular and bold), vendor libraries and alert sound,
  that the native SQLite module is a 64-bit Windows Node-API DLL, and that
  the app and installer carry the `package.json` version and author
  (Windows shows them in Properties). better-sqlite3 needs no rebuild for
  Electron: its prebuilt binary uses Node-API, which works in both Node and
  Electron, and its npm package ships `prebuilds/win32-x64.node`, so the
  installer can also be built on a Mac (no Wine needed). The
  installer runs as administrator to add the firewall rule `e-Prescription`
  (the app's exe, TCP 3000, **Private** profile only;
  `build/installer.nsh`); the uninstaller removes it and never deletes the
  user-data folders. No code-signing certificate yet: Windows SmartScreen
  shows "Windows protected your PC" once (More info → Run anyway).
- **Tests** (`tests/electron/`) set `E_PRESCRIPTION_USER_DATA`,
  `E_PRESCRIPTION_LOCAL_DATA`, `E_PRESCRIPTION_PORT` and
  `E_PRESCRIPTION_TEST=1` (test hooks: fake network adapters, a short QR
  time-out, and `E_PRESCRIPTION_TEST_FAIL_MOVE=<file>`: the data-folder
  move fails while that file exists), so they never touch the real
  `%APPDATA%` or `%LOCALAPPDATA%`.

## Deployment as a Windows service (alternative)

Step-by-step guide for the clinic: [docs/INSTALL.md](docs/INSTALL.md).

- **Settings** live in `.env` in the app folder (start from
  `deploy/.env.example`, which explains every setting). The service runs
  `node --env-file=.env server.js`, so `.env` is read on every start. No
  quotes around paths: inside double quotes Node turns `\n` into a line
  break.
- **`deploy/install.ps1`** (admin, safe to run again): checks Node.js 22.2+ and
  NSSM, creates `.env` and asks for the PINs (`-ChangePins` to change them),
  checks every setting through `scripts/check-config.js` (so it reads `.env`
  exactly as Node does), stops the service, runs `npm ci --omit=dev`,
  creates the data, logs and archive folders, limits `.env` to the service
  account and administrators, adds the firewall rule
  `e-Prescription-HTTP-In` (TCP `PORT`, **Private** profile only), and
  installs the `e-prescription` service with NSSM running as the current
  Windows user (so it can write to that user's Google Drive folder). The
  service starts at boot, restarts after 5 s if it exits, gets 15 s to shut
  down gracefully, and logs to `logs/service.log` (rotated at 5 MB). It ends
  by checking `/health`.
- **`deploy/uninstall.ps1`** (admin): removes the service and the firewall
  rule. Keeps the data, PDFs, `.env` and logs.
- **`deploy/backup.ps1`**: copies the data folder to
  `ARCHIVE_DIR/backups/data-YYYY-MM-DD_HHMMSS` (`scripts/backup.js`). The
  database is copied with SQLite's online backup, so it is consistent even
  while the server runs, and the copy is checked (`integrity_check`). The
  handwriting PNGs are copied too. The session secret is not copied (it
  must not leave the PC; after a restore the screens ask for the PIN again).
- The scripts target Windows PowerShell 5.1 and are ASCII-only;
  `tests/integration/deploy-scripts.test.js` parses them with PowerShell 5.1
  and runs the shared helpers.

### GET /health

No login needed; no paths or patient data in the answer. Example:

```json
{ "status": "ok", "version": "1.0.0", "uptimeSeconds": 5400,
  "database": { "ok": true }, "archive": { "writable": true } }
```

- `status` is `ok`, `degraded` (HTTP 200: the archive folder is missing or
  not writable; prescriptions still flow and PDFs wait) or `error` (HTTP
  503: the database does not answer).
- The archive check writes and removes a tiny hidden file in the archive
  folder. Because that is a Google Drive folder, a good result is reused for
  5 minutes and a bad one for 30 seconds.
- At startup the server creates the archive folder if the folder it lives
  in exists (e.g. `My Drive`), but never creates `My Drive` itself, so a
  missing Drive set-up shows as `degraded`. Writing a session PDF and
  `scripts/backup.js` follow the same rule: without `My Drive` the PDF
  waits (archive warning, retries) and the backup fails, instead of going
  to a local folder Drive would never sync.
- The pharmacy screen shows it as a status line at the bottom
  (`public/pharmacy/health-line.js`), checked on load, on reconnect and every
  minute; it turns yellow with what to do when something is wrong.
