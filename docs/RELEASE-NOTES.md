# e-Prescription 1.0.0: release notes

Release candidate for the clinic trial, 5 December 2026. CIIGUS Software.

- **Installer:** `e-Prescription-Setup-1.0.0.exe` (Windows 10/11, 64-bit),
  about 127 MB, built with `npm run dist`. The size and SHA-256 of the
  build handed to the clinic are recorded at the end of this file.
- **Install guide:** [INSTALL.md](INSTALL.md). **For the clinic staff:**
  [HANDOVER.md](HANDOVER.md). **Screens:** [screenshots/](screenshots/).

## What works

**Doctor (iPad, from its home-screen icon in Safari)**
- PIN screen; **Start Session**; one session open at a time.
- **Typed** prescriptions (one or more lines of medicine, dosage,
  instructions, in English, Sinhala or Tamil) or **handwritten** ones
  (stylus, finger or mouse; Undo and Clear), with the patient ID or token.
- **Send** says *Sent RX-YYYYMMDD-NNNN* only after the pharmacy PC has saved
  it. The list shows each one as Sent, then Dispensed within a second.
- A send that cannot get through waits on the iPad and goes by itself when
  the WiFi is back, never twice, and survives a page reload.

**Pharmacy (desktop app on the Windows PC)**
- PIN screen, then **Start receiving** (turns on the alert sound).
- Live queue in arrival order, with a sound and a notice that stays until
  clicked. Handwriting is shown as the picture the doctor drew, never as
  text and never blank (a loading message or an error with Retry until
  it has loaded); tap it for full screen.
- **Dispensed**; **End Session** with a confirmation.
- Status line (version, uptime, database, archive folder); *Doctor's iPad
  connected / not connected*; a warning if the PC's network address changed.

**Archive and backups**
- One dated PDF per session in the Google Drive folder:
  `YYYY-MM-DD_session-<id>.pdf`, with every prescription, its times, the
  typed lines (Sinhala and Tamil included) or the handwriting as a picture.
- If the folder is missing (Drive not running), the session still closes,
  nothing is lost, the pharmacy screen warns, and the PDF is written when
  the folder is back. The app never creates Google Drive's `My Drive`
  folder itself.
- A checked backup of the database and handwriting after every End Session
  (and with **Back up now**); the newest 30 are kept.

**Desktop app**
- One setup program; first-run setup (PINs, clinic name, archive folder);
  PINs stored encrypted for the Windows user (DPAPI), never shown again.
- Starts at Windows sign-in, lives in the tray; closing the window never
  stops it; **Quit** warns first and shuts down cleanly. Keeps the PC awake
  while a session is open.
- **Connect doctor's iPad** by QR code (the address only, never a PIN).
- **Settings** (pharmacy PIN needed): clinic name, archive folder, PINs.
  A new PIN logs every screen out (the lost-iPad procedure).
- The pharmacy window opens maximized and remembers its size and place,
  always on screen; the setup and Settings windows fit a 1366x768 screen.
- If it cannot start, an error window says why and that the prescriptions
  are not lost, with Try again and Quit. Setup never appears again by
  mistake.
- Version 1.0.0 shown in the tray tooltip, Settings, the error window, the
  status line, `/health` and the `.exe` file properties (by CIIGUS Software).

**Safety**
- Saved to the database (SQLite, WAL, full sync) before the doctor is told
  *Sent*; unique IDs across restarts and midnight; a crash or power cut
  loses nothing that was confirmed. Nothing ever deletes a prescription.
- Every screen, API route and live event needs the right PIN; lockouts
  after wrong PINs. No patient data in the logs.
- Works with the internet unplugged; no online fonts, libraries or
  analytics.

**Alternative install:** a Windows service with PowerShell scripts
(`deploy/`), for a PC that must serve the iPad before anyone signs in.

## Known limitations

- **Handwriting is portrait only.** Turning the iPad sideways locks the pad
  (the drawing is kept) until it is upright again. Typed works either way.
- **Sinhala repaya in the PDF:** the repaya form (ර් + ZWJ + consonant, as in
  ධර්‍ම) is printed as ර් followed by the consonant (ධර්ම), which reads the
  same. On the screens it is shown correctly.
- **Plain HTTP on the clinic WiFi.** Prescriptions and PINs travel
  unencrypted between the iPad and the PC. This is why the clinic devices
  must be on their own WPA2/WPA3 network, never the guest WiFi.
- **No code-signing certificate.** Windows shows "Windows protected your PC"
  once at install (More info > Run anyway) and lists the publisher as
  unknown.
- **The server runs only while the app runs**, that is while the pharmacist
  is signed in to Windows (or, with the service install, while the PC is
  on). Google Drive also uploads only while someone is signed in.
- One doctor session and one pharmacy counter at a time (phase 1 scope).
- **Not yet checked on Windows itself:** the four PowerShell tests and the
  installed app (see "Checks still to do on the Windows PC").
- Review findings that were not fixed in this release are listed below.

## Test results

`npm run test:all`, run three times in a row on the final code (macOS,
Apple Silicon; Node 26; Electron 45.6.1):

| Run | Unit + integration (node:test) | End-to-end + desktop app (Playwright) |
|---|---|---|
| 1 | 206 passed, 0 failed, 4 skipped | 93 passed, 0 failed |
| 2 | 206 passed, 0 failed, 4 skipped | 93 passed, 0 failed |
| 3 | 206 passed, 0 failed, 4 skipped | 93 passed, 0 failed |

The 4 skipped tests need Windows PowerShell 5.1 (they parse and run the
`deploy/` scripts) and run on the Windows PC. One desktop-app test failed
once *before* these runs, under heavy load from an installer build: the
test hid the window before the app had shown it. The test now waits until
the window is on screen (`tests/electron/fixtures.js`); it passed every
time since.

### Coverage

End-to-end scenarios (from the e2e-handoff-test skill), each run in
Chromium and WebKit (WebKit stands in for iPad Safari):

| # | Scenario | Test | Chromium | WebKit |
|---|---|---|---|---|
| 1 | PIN screens block both views | `tests/e2e/pin.spec.js` (doctor and pharmacy) | 6/6 | 6/6 |
| 2 | Typed prescription reaches the pharmacy within 1 s with an ID, notice and sound | `tests/e2e/handoff.spec.js` | 3/3 | 3/3 |
| 3 | Handwritten prescription shows as an image, not text | `tests/e2e/handwriting.spec.js` | 3/3 | 3/3 |
| 4 | Dispensed shows on the doctor's screen within 1 s | `tests/e2e/queue.spec.js` | 3/3 | 3/3 |
| 5 | Five quick sends arrive in order with unique IDs | `tests/e2e/queue.spec.js` | 3/3 | 3/3 |
| 6 | Doctor offline for a few seconds: nothing lost, both resync | `tests/e2e/reliability.spec.js` | 3/3 | 3/3 |
| 7 | Server restart mid-session: both reconnect, same queue | `tests/e2e/reliability.spec.js` | 3/3 | 3/3 |
| 8 | End Session writes one dated PDF with every prescription ID | `tests/e2e/archive.spec.js` | 3/3 | 3/3 |
| 9 | Typed prescription without a patient ID is refused clearly | `tests/e2e/handoff.spec.js` | 3/3 | 3/3 |

Desktop app (`tests/electron/`, the real app in a temp folder):

| Spec | What it proves | Passed |
|---|---|---|
| `desktop.spec.js` | First-run setup refuses unsafe PINs, stores them encrypted | 3/3 |
| `desktop.spec.js` | Pharmacy window: maximized, inside the work area, locked to this app, version 1.0.0 | 3/3 |
| `desktop.spec.js` | Closing the window keeps the server running; a session keeps the PC awake | 3/3 |
| `desktop.spec.js` | Quit warns; Quit shuts down cleanly | 3/3 |
| `desktop.spec.js` | Only one copy runs | 3/3 |
| `desktop.spec.js` | Port taken by another program / by the Windows service: clear message, Try again | 3/3 each |
| `desktop.spec.js` | Settings needs the pharmacy PIN; a new PIN logs everyone out; the window fits the screen | 3/3 |
| `connect.spec.js` | QR holds only the doctor URL; hides after 2 minutes or when the iPad connects; address-changed warning | 3/3 each |
| `connect.spec.js` | Backups after End Session and Back up now | 3/3 |
| `connect.spec.js` | Old roaming data folder moved before the server starts | 3/3 |
| `startup-errors.spec.js` | Failed data-folder move / damaged database / unreadable settings: error window, never setup, nothing lost | 3/3 each |
| `window.spec.js` | Window size and place remembered, always on screen | 3/3 |

### Installer check

`npm run dist` then `scripts/check-package.js`: the package holds exactly
the production dependencies (95 modules, no dev tools), the app's files,
the Sinhala and Tamil fonts (regular and bold), the vendor libraries and
the alert sound; the SQLite module is a 64-bit Windows Node-API DLL; the app
and installer carry version 1.0.0 by CIIGUS Software. A packaged build of
the same app was started and its database answered (`/health`:
database ok), with better-sqlite3 loaded from `app.asar.unpacked`.

## Safety and code review

The `safety-review` checklist and `/code-review` (level high) were run over
the whole project, `electron/`, `deploy/` and `scripts/` included.

**Fixed in this release (High):** tapping **Start Session** while a send
was still waiting for its reply cleared the form under it; if the server
then refused that send (its session had ended), the prescription was gone
and had to be re-entered from memory. The form now stays filled in
(`public/doctor/doctor.js`; test in `tests/e2e/waiting-send.spec.js`).

**Also fixed:** the `.exe` named "GitHub, Inc." as its company (now CIIGUS
Software); the setup and Settings windows were taller than a 1366x768
screen above the taskbar (now fitted, with scrolling).

**Not fixed: for CIIGUS Software to decide** (none can lose or change a
saved prescription):

| Severity | Finding | Where | Suggested fix |
|---|---|---|---|
| Medium | Error pages show a stack trace with folder paths to any device on the WiFi, and the raw request body (for login: the PIN typed) is written to the log. | `server.js:71` (no error handler), `src/api.js:14` | A final Express error handler that answers `{ error }` and logs only the error type. |
| Medium | Saving Settings drops the remembered iPad address, so the "address changed" warning stops working; a Settings save at the same moment as an iPad connecting could put the old PINs back. | `electron/main.js:569`, `:244` | Build the new settings from `{ ...settings, ... }`; write settings one at a time. |
| Medium | End Session replies only after the whole PDF is built; with many handwritten prescriptions this can pass the pharmacy's 10 s wait, so it says "may still be open" (it is closed) and a retry builds the PDF twice. | `src/socket.js:174`, `public/pharmacy/end-session.js:2` | Reply as soon as the session is closed; report the PDF through `archive:status`. |
| Medium | Prescriptions that arrive while the pharmacy screen is disconnected, in a session started during that time, appear without sound or notice. | `public/pharmacy/pharmacy.js:32` | Announce every unseen prescription of a new session after a reconnect. |
| Medium | Two sends in quick succession while the pharmacy screen's session is out of date: the first appears without sound or notice. | `public/pharmacy/pharmacy.js:95` | Let the reload report every new ID, and announce each. |
| Medium | Plain HTTP on the clinic WiFi (PINs and login cookies readable by anyone who knows the WiFi password). | `src/auth.js:200` | Accepted for phase 1; mitigated by the separate WPA2/WPA3 network. |
| Low | Patient IDs may contain invisible or right-to-left control characters, which could make one token look like another. | `src/validation.js:32` | Refuse Unicode control and format characters. |
| Low | One damaged row would stop the whole queue from loading. | `src/prescriptions.js:16` | Show that one prescription as unreadable instead. |
| Low | `/health` can fail (seen as "not reachable") if the archive path is a file or the probe file is locked. | `src/health.js:50` | Wrap the removal of the probe file in try/catch. |
| Low | A backup can fail for no real reason if a handwriting file is being renamed at that moment (service install). | `scripts/backup.js:57` | Check the name before `statSync`, or ignore ENOENT. |
| Low | A backup cut short by a power cut leaves a hidden `.partial` folder in Drive for good. | `scripts/backup.js:42` | Remove stale `.partial` folders at the start of a backup. |
| Low | A failed save of the iPad's address is an unhandled promise rejection. | `electron/main.js:244` | try/catch, log it. |
| Low | The test hooks can be switched on in an installed app with an environment variable (needs access to the PC's user account). | `electron/main.js:33` | Accept, or ignore them when `app.isPackaged`. |
| Low | `/health` (no login) shows the version and uptime. | `src/health.js:62` | Accept: `install.ps1` and the status line need it. |

## Checks still to do on the Windows PC

These cannot be done on the Mac this release was built and tested on.

- [ ] In the project folder: `npm ci`, then `npm run test:all`. Expect 0
      failed and **0 skipped** (the 4 PowerShell tests run on Windows).
- [ ] Install `e-Prescription-Setup-1.0.0.exe` (INSTALL.md A4): SmartScreen
      "Run anyway" once; the firewall rule appears (Private only).
- [ ] First-run setup, then <http://localhost:3000/health> shows
      `"status":"ok"`, `"database":{"ok":true}`, `"version":"1.0.0"`.
- [ ] On a 1366x768 screen: the pharmacy window is maximized with the
      status line above the taskbar; the Settings window's **Save** can be
      reached.
- [ ] Right-click `e-Prescription.exe` > Properties > Details: product
      version 1.0.0, company CIIGUS Software.
- [ ] The smoke test (INSTALL.md A8) with the real iPad.

## Go-live checklist

- [ ] **Network:** the clinic devices on their own WPA2/WPA3 WiFi; guest
      WiFi separate; the pharmacy PC's network set to **Private**.
- [ ] **DHCP reservation** for the pharmacy PC (INSTALL.md step 1).
- [ ] **Google Drive for Desktop** in Mirror mode, signed in with the
      clinic's account, `My Drive\e-Prescription` created; the account has
      2-Step Verification; the folder is not shared by link.
- [ ] **PC:** sleep set to Never; Windows Update active hours; the
      pharmacist's Windows user has a password and the PC locks when left.
- [ ] **Installed** (`e-Prescription-Setup-1.0.0.exe`) and first-run setup
      done with the **real PINs**, given only to the doctor and the
      pharmacy staff.
- [ ] **iPad connected** by QR: Add to Home Screen first, then the PIN from
      the icon. The iPad has its own passcode.
- [ ] **Smoke test** (INSTALL.md A8) passed with test data only.
- [ ] **Windows PC checks** above all ticked.
- [ ] **HANDOVER.md "Who to call"** filled in.
- [ ] **HANDOVER.md privacy decisions** made and written down (who may open
      the Drive folder, how long records are kept, telling patients, who is
      responsible), before the Personal Data Protection Act's core
      provisions apply on 1 January 2027.
- [ ] **Staff walked through** HANDOVER.md (start of day, end of day, the
      messages table, lost iPad).
- [ ] **Rehearsal** done and its notes written below; anything it found
      fixed or accepted.
- [ ] Git tag `v1.0.0` (CIIGUS Software).

## Rehearsal notes

*Not rehearsed yet.* After a full rehearsal with the real iPad and the
pharmacy PC, write here anything that went wrong or was confusing, and
what was done about it.

## Build

| File | Size | SHA-256 |
|---|---|---|
| `dist/e-Prescription-Setup-1.0.0.exe` | 132,876,093 bytes (127 MB) | `096b209471ce1f00b194a9edc5f5cdeb4b93edc83c69afb2d0c43d9bc2a3444e` |

Built on macOS (Apple Silicon) with electron-builder 26.18.0, 5 December
2026, from branch `feature/phase-9-final-check`. A rebuild gives a different
checksum; check the copy you install against this one (PowerShell:
`Get-FileHash .\e-Prescription-Setup-1.0.0.exe`).
