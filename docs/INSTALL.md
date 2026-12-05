# Installing e-Prescription on the pharmacy PC

This guide is for the person setting up the system at the clinic. You do
not need to be a programmer. Follow the steps in order; each one says how
to check it worked. Allow about 45 minutes.

The pharmacy PC runs the server. The doctor's iPad and the pharmacy screen
both talk to it over the clinic WiFi. The internet is only needed for the
installation and for Google Drive to upload the session PDFs: prescriptions
still go from the doctor to the pharmacy when the internet is down.

**Use only made-up test data while setting up** (patient `TOKEN-TEST-1`,
medicine `Test Medicine 10mg`). Session PDFs are never deleted, so anything
you send while testing stays in the archive.

## Two ways to install: which one?

| | **Desktop app** (recommended) | **Windows service** (alternative) |
|---|---|---|
| Install | One setup program, then a setup window | PowerShell scripts, Node.js and NSSM |
| Runs | While the pharmacist is signed in to Windows (starts at sign-in, lives in the tray) | From PC start-up, even before anyone signs in |
| Settings and PINs | Settings window (tray menu) | `.env` file and `install.ps1 -ChangePins` |
| Connect the iPad | QR code | Type the address |
| Backups | Automatic after every End Session, plus **Back up now** | `backup.ps1`, or a scheduled task |

Use the **desktop app** unless the PC must serve the iPad after a restart
with nobody signing in. Google Drive only uploads while someone is signed in
anyway, so for most clinics the desktop app is the right choice. **Never
install both** on the same PC: only one server can run (the app tells you
if the service is already running).

Steps 1, 2 and 3 are the same for both. Then follow **A** (desktop app) or
**B** (Windows service).

## What you need

- The pharmacy PC: Windows 10 or 11, plugged in, on the clinic network
  (a network cable is best; WiFi works).
- The pharmacist's own Windows user, signed in. For the service (B) you
  also need a Windows **administrator** account and a password on the
  pharmacist's user.
- The clinic's Google account for the archive.
- The router's admin password (or someone who has it).
- The setup program `e-Prescription-Setup-1.0.0.exe` (A), or the app folder
  `e-prescription` (B), e.g. on a USB stick.
- The doctor's iPad.

## 1. The clinic network

**A WiFi network for clinic devices only.** Prescriptions travel between
the iPad and the PC **unencrypted** on the WiFi (plain `http`). Put the
pharmacy PC and the doctor's iPad on their own network with **WPA2 or
WPA3** and a strong password that patients and visitors are never given.
Guest or patient WiFi must be a **separate** network (most routers have a
"guest network" setting that keeps guests apart). Never put the clinic
devices on the guest network.

**A fixed address for the PC.** The iPad finds the server by the PC's
address (like `192.168.1.20`). If the router hands the PC a different
address tomorrow, the iPad loses it. A **DHCP reservation** tells the router
to always give this PC the same one.

1. On the pharmacy PC, open **Command Prompt** and type `ipconfig /all`.
   Under the adapter you use ("Ethernet" or "Wi-Fi"), note:
   - **IPv4 Address**, e.g. `192.168.1.20`
   - **Physical Address**, e.g. `3C-52-82-1A-2B-3C`
2. Open the router's admin page in a browser (often `http://192.168.1.1` or
   `http://192.168.0.1`; it is usually printed on the router) and sign in.
3. Find the setting called **DHCP reservation**, **Address reservation**,
   **Static lease** or **LAN > DHCP > Reserved IP** (the name depends on the
   router). Add one for the PC's Physical (MAC) Address with its current IPv4
   address. Save.
4. Make the network **Private** on the PC, so Windows allows the iPad in:
   **Settings > Network & internet > Ethernet** (or **Wi-Fi > the clinic
   network**) **> Network profile type: Private network**.

**Check:** restart the PC, run `ipconfig` again: the IPv4 address is the same.

## 2. Google Drive for Desktop in Mirror mode

Session PDFs and backups are saved into a folder that Google Drive copies
to the cloud. **Mirror** mode keeps a real copy of the files on the PC, so
the app can always write to it, even offline.

1. Sign in to Windows as the **pharmacist's user**.
2. Download and install **Google Drive for Desktop** from
   <https://www.google.com/drive/download/> and sign in with the clinic's
   Google account.
3. Click the Drive icon in the taskbar > **gear icon > Preferences >
   Google Drive** and choose **Mirror files**. Note the folder it shows,
   usually `C:\Users\<pharmacist>\My Drive`. Click **Save**.
4. In File Explorer, open that `My Drive` folder and create a folder named
   `e-Prescription` in it.

**Google Drive only uploads while someone is signed in to Windows.** After
a restart, sign in as the pharmacist, or PDFs and backups wait on the PC
until you do.

**Check:** put any small file in `My Drive\e-Prescription`; within a minute
it appears at <https://drive.google.com>. Then delete that test file.

**Who may open the archive folder.** The session PDFs and the backups in
`My Drive\e-Prescription` hold patient IDs and prescriptions (the backups
hold the whole database). Treat the folder like the paper prescription
files:

- Keep it in the **clinic's own Google account**, protected with a strong
  password and **2-Step Verification** (Google account > Security).
- **Never share it by link** ("Anyone with the link"), and never share it
  with personal Google accounts. If someone must see it, share it with
  that person by name, and remove them when they no longer need it.
- The clinic decides who those people are (for example the doctor and the
  pharmacist in charge) and writes their names in `docs/HANDOVER.md`
  ("Privacy decisions").
- Anyone who can sign in to the pharmacist's Windows user can open the
  folder on the PC too: lock the PC (Windows key + L) when nobody is at it.

## 3. Keep the PC awake

If the PC sleeps, the iPad cannot reach it. (The desktop app also keeps the
PC awake by itself while a clinic session is open, but set this anyway.)

1. **Settings > System > Power & battery > Screen and sleep** (Windows 10:
   **Settings > System > Power & sleep**): set **"When plugged in, put my
   device to sleep after"** to **Never**. The screen may still turn off.
2. In **Settings > Windows Update > Advanced options > Active hours**, set
   the clinic's opening hours so updates never restart the PC during a
   session.

---

# A. Desktop app (recommended)

## A4. Install the app

1. Sign in to Windows as the pharmacist. Double-click
   `e-Prescription-Setup-1.0.0.exe`.
2. **"Windows protected your PC"** appears, because the setup program is
   not signed with a certificate yet. Click **More info**, check that the
   app is **e-Prescription-Setup-1.0.0.exe**, then click **Run anyway**.
   This is needed only once.
3. Say **Yes** when Windows asks to allow changes (the installer adds the
   firewall rule the iPad needs: port 3000, this app only, **Private
   networks only**).
4. Click **Install**, then **Finish**. The app starts.

If Windows Firewall later asks whether e-Prescription may use **public**
networks, click **Cancel**: the clinic network is Private (step 1).

## A5. First-run setup

The setup window asks for:

- **Doctor PIN** and **Pharmacy PIN**, each typed twice (4 to 32
  characters, different from each other; digits are easiest on the iPad).
  Nothing shows while you type. Give the doctor PIN only to the doctor, and
  the pharmacy PIN only to the pharmacy staff.
- **Clinic name**, as it should appear on the PDFs.
- **Archive folder**: it suggests `My Drive\e-Prescription` from step 2.
  Use **Choose…** to pick another folder.

Click **Save and start**. The PINs are stored encrypted for this Windows
user only; they are never shown again. The pharmacy screen opens, and so
does the window to connect the iPad (next step).

## A6. Connect the doctor's iPad by QR code

The **Connect the doctor's iPad** window shows a QR code and the same
address as text (e.g. `http://192.168.1.20:3000/doctor/`). The QR code
contains only that address, never a PIN.

1. If the window asks to choose a network, pick the clinic WiFi (the one
   whose address matches `ipconfig` in step 1).
2. On the iPad, open the **Camera** and point it at the QR code. Tap the
   link that appears; it opens in Safari.
3. In Safari tap **Share > Add to Home Screen** > name it `e-Prescription`
   > **Add**.
4. Open the **new icon** on the home screen and enter the doctor PIN.
   **Add to the home screen first, then log in from the icon** (a login in
   Safari does not carry over to the icon).

The QR code hides as soon as the iPad connects, or after 2 minutes. Open
the window again any time: tray menu **Connect doctor's iPad**, or in
Settings.

Handwriting works with the iPad upright (portrait). Typed prescriptions work
either way.

## A7. Daily use: the window and the tray icon

- The app starts by itself when the pharmacist signs in to Windows, with
  the pharmacy screen open and **maximized** (so the status line at the
  bottom is always above the taskbar). If you make the window smaller or
  move it, it opens that way next time, always on the screen. Enter the
  pharmacy PIN, then click **Start receiving** (this turns on the alert
  sound). Keep the volume up.
- The top bar shows **Doctor's iPad connected** or **Doctor's iPad not
  connected**.
- **Closing the window does not stop e-Prescription.** It keeps running in
  the **tray** (the blue cross icon by the clock; click **^** if it is
  hidden) and the iPad can still send. Click the icon to open the window.
- The tray icon's menu:
  - **Open**: shows the pharmacy screen.
  - **Connect doctor's iPad**: the QR code.
  - **Settings**: clinic name, archive folder, PINs, last backup (asks for
    the pharmacy PIN first).
  - **Back up now**.
  - **Quit**: stops e-Prescription. It warns first, because the iPad cannot
    send until the app is started again. Only quit at the end of the day.
- If the pharmacy screen says **This PC's address changed. The doctor's
  iPad must reconnect.**, the router gave the PC a new address (check the
  DHCP reservation, step 1). Click **Show the QR code** and connect the
  iPad again (A6).
- At the bottom a small grey line shows the server's status, e.g.
  `Server 1.0.0 · running 5 min · database OK · archive folder OK`. It
  turns yellow if something needs attention.

## A8. Smoke test (5 minutes)

Use only test data. Tick each line.

| # | Do this | You should see |
|---|---|---|
| 1 | Pharmacy PC: enter the pharmacy PIN, click **Start receiving** | Green **Connected**; status line ends with `database OK · archive folder OK` |
| 2 | iPad: open the home-screen icon | Pharmacy shows **Doctor's iPad connected** |
| 3 | iPad: tap **Start Session** | The session label, e.g. "Session 1 · started 09:00" |
| 4 | iPad: patient `TOKEN-TEST-1`, medicine `Test Medicine 10mg`, dosage `1 tablet`, tap **Send** | iPad says **Sent RX-…**; within a second the pharmacy shows it with a sound and a notice |
| 5 | iPad: tap **Handwrite**, patient `TOKEN-TEST-2`, write a few words, **Send** | The pharmacy shows the handwriting as a picture |
| 6 | Pharmacy: click **Dispensed** on `TOKEN-TEST-1` | The iPad shows it as **Dispensed** within a second |
| 7 | Pharmacy: close the window (X), then send `TOKEN-TEST-3` from the iPad | The iPad says **Sent**; click the tray icon: it is in the queue |
| 8 | iPad: turn WiFi off, fill `TOKEN-TEST-4`, tap **Send**; wait 10 s; turn WiFi back on | iPad shows "NOT sent yet…", then **Sent** once WiFi is back; the pharmacy gets it once |
| 9 | Pharmacy: **End Session**, confirm | "Archived as 2026-…_session-1.pdf"; the PDF is in `My Drive\e-Prescription`, and a new backup folder in `My Drive\e-Prescription\backups` |
| 10 | Open the PDF | All four test prescriptions, with the handwriting as a picture |

If every line is ticked, the system is ready.

## A9. Backups, PINs and problems

**Backups** are made automatically after every **End Session**, and with
**Back up now** in the tray menu. Each one is a folder
`My Drive\e-Prescription\backups\data-<date>_<time>` holding a checked copy
of the database and the handwriting images. The newest 30 are kept; older
backup folders are removed, and nothing else in that folder is ever
touched. **Settings** shows when the last backup was made (and if it
failed). The backups contain patient data, like the session PDFs: keep the
Google account secure.

**If the iPad is lost or stolen, change the doctor PIN at once:** tray >
**Settings** > pharmacy PIN > **Change the doctor PIN** > **Save**. Every
screen is logged out, including the lost iPad, and only the new PIN works.
Then log in again on the pharmacy screen and on the new iPad.

**Where things are kept** (all kept when the app is uninstalled or updated):

- Database, handwriting images and logs:
  `%LOCALAPPDATA%\e-Prescription` (type it in File Explorer's address bar).
- Settings (PINs encrypted): `%APPDATA%\e-Prescription\settings.json`.

| Problem | What to do |
|---|---|
| The iPad cannot open the page | Is the PC on and awake, and is e-Prescription running (tray icon)? Is the iPad on the clinic WiFi (not mobile data or guest WiFi)? Is the network Private (step 1)? Does the pharmacy screen say the address changed (A7)? |
| A window **"e-Prescription is not running"** | It says what went wrong in red, and in green that **your prescriptions are not lost** and where they are. Do what the green text says (for example close a backup program), then click **Try again**. If it stays, call support. **Never install the app again or set it up again** to get past it: the setup window only appears on a brand-new PC. |
| **"Port 3000 is already used by another e-Prescription server"** | The Windows service (B) is also installed. Use only one: stop the service (`deploy\uninstall.ps1`, see B), then **Try again**. |
| **"Port 3000 is already used by another program"** | Close that program or restart the PC, then **Try again**. |
| Status line: **archive folder NOT writable** | Is Google Drive for Desktop running and signed in? Does the archive folder exist (Settings)? Prescriptions still work, and the PDF is written when the folder is back. |
| Status line: **database NOT OK** | Quit the app from the tray and start it again (Start menu > e-Prescription). If it stays, call support. |
| Forgot the pharmacy PIN | Settings needs it. Call support. |
| Something else | The log is `%LOCALAPPDATA%\e-Prescription\logs\app.log`. |

**Updating:** run the new setup program; it replaces the app and keeps all
data and settings. Then do the smoke test.

**Uninstalling:** **Settings > Apps > e-Prescription > Uninstall**. This
removes the app and its firewall rule. The database, images, settings, PDFs
and backups are **kept** (see "Where things are kept").

---

# B. Windows service (alternative)

## B4. Install Node.js and NSSM

Node.js runs the server; NSSM turns it into a Windows service that starts
with the PC.

1. Right-click **Start > Terminal (Admin)** (or **Windows PowerShell
   (Admin)**). Say **Yes** to the prompt.
2. Type these two lines, pressing Enter after each:

   ```powershell
   winget install --id OpenJS.NodeJS.LTS
   winget install --id NSSM.NSSM
   ```

   (Without `winget`: install the **LTS** version from <https://nodejs.org>,
   and download NSSM 2.24 from <https://nssm.cc/download>; copy
   `win64\nssm.exe` from the zip into the app's `deploy` folder in B5.)
3. **Close this window and open a new Terminal (Admin)**, so it sees the
   new programs.

**Check:** `node --version` shows `v22.2.0` or newer (any current LTS is
fine; `install.ps1` stops on an older one); `nssm version` shows NSSM.

## B5. Copy the app, settings and installation

Copy the `e-prescription` folder to `C:\e-prescription`.

- Not into `Program Files` (the server needs to write its data there).
- Not into the Google Drive folder (the database must not be synced while
  in use; backups go to Drive instead).

1. In the admin Terminal:

   ```powershell
   cd C:\e-prescription
   copy deploy\.env.example .env
   notepad .env
   ```

2. In Notepad, fill in (no quotes around values):
   - `ARCHIVE_DIR=` the Drive folder from step 2, e.g.
     `ARCHIVE_DIR=C:\Users\Pharmacist\My Drive\e-Prescription`
   - `CLINIC_NAME=` the clinic's name as it should appear on the PDFs.
   - Leave the PINs empty: the installer asks for them.

   Save and close Notepad. Every setting is explained in the file.
3. Run the installer:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\deploy\install.ps1
   ```

4. It asks for:
   - the **doctor PIN** and the **pharmacy PIN**, each twice (4 to 12
     digits, different from each other). Nothing shows while you type.
   - the **pharmacist's Windows password** (a Windows sign-in box), so the
     service can run as that user.

   It then installs the app's packages, creates the folders, opens port
   3000 in the firewall for Private networks only, installs the
   **e-prescription** service and starts it.
5. At the end it prints **Installed.** and the addresses to use, e.g.:

   ```
   Pharmacy screen (this PC):  http://localhost:3000/pharmacy/
   Doctor screen (iPad):       http://192.168.1.20:3000/doctor/
   ```

   Write down the doctor address. Yellow **WARNING** lines tell you what
   still needs attention (for example a Public network or a missing Drive
   folder); fix it and run the installer again.

The installer is safe to run again at any time. It keeps the settings, the
PINs and all data. **To change the PINs** (for example if the iPad is lost
or stolen, at once), run it with `-ChangePins`; that screen is then signed
out on every device:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\install.ps1 -ChangePins
```

For the PC to sleep never, you can also run, in the admin Terminal:

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
```

After a restart the server starts by itself (before anyone signs in).
**Sign in as the pharmacist** so Google Drive can upload the PDFs.

## B6. Set up the screens

**Pharmacy PC:** open Edge or Chrome at `http://localhost:3000/pharmacy/`,
enter the pharmacy PIN, and pin the tab. Each time the page is opened,
click **Start receiving**. The top bar shows whether the doctor's iPad is
connected; the grey line at the bottom shows the server status.

**Doctor's iPad:** in **Safari**, open the doctor address from B5 (e.g.
`http://192.168.1.20:3000/doctor/`), tap **Share > Add to Home Screen** >
**Add**, then open the new icon and enter the doctor PIN.

Then do the smoke test (A8; skip line 7).

## B7. Backups

The database and the handwriting images are in `C:\e-prescription\data`.
To copy them to `My Drive\e-Prescription\backups`, run as the pharmacist
(no admin needed):

```powershell
powershell -ExecutionPolicy Bypass -File C:\e-prescription\deploy\backup.ps1
```

It is safe while the server is running, checks the copy and prints how many
prescriptions it saved. To run it every evening at 9 pm automatically, run
this once in a normal (not admin) Terminal as the pharmacist:

```powershell
schtasks /Create /TN "e-Prescription backup" /SC DAILY /ST 21:00 /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\e-prescription\deploy\backup.ps1"
```

(It runs when the pharmacist is signed in at that time.)

## B8. Updating, problems and uninstalling

**Updating:** copy the new app files over `C:\e-prescription` (keep `.env`,
`data` and `logs`), run `install.ps1` again in an admin Terminal in that
folder, and do the smoke test.

| Problem | What to do |
|---|---|
| The iPad cannot open the page | Is the PC on and awake? Is the iPad on the clinic WiFi? Has the PC's address changed (`ipconfig`; step 1)? Is the network Private? Is the service running: `Get-Service e-prescription` should say **Running**. |
| Status line: **archive folder NOT writable** | Is Google Drive for Desktop running and signed in? Does the `ARCHIVE_DIR` folder in `.env` exist? Prescriptions still work. |
| Status line: **database NOT OK** | `Restart-Service e-prescription` (admin Terminal). If it stays, call support. |
| Pharmacy page shows **Reconnecting…** | The service is stopped or restarting: `Start-Service e-prescription`. |
| The service does not start | Has the pharmacist's Windows password changed? Run the installer again. Otherwise look at `C:\e-prescription\logs\service.log`. |
| Changed a setting in `.env` | `Restart-Service e-prescription` (admin Terminal). |

The server's own check is at `http://localhost:3000/health` on the PC.

**Uninstalling:**

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\uninstall.ps1
```

This removes the service and the firewall rule only. The data, the PDFs,
the backups and `.env` are kept. To remove everything, make a backup first,
then delete `C:\e-prescription` by hand.
