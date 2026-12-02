# Installing e-Prescription on the pharmacy PC

This guide is for the person setting up the system at the clinic. You do
not need to be a programmer. Follow the steps in order; each one says how
to check it worked. Allow about an hour, plus time for downloads.

The pharmacy PC runs the server. The doctor's iPad and the pharmacy screen
both talk to it over the clinic WiFi. The internet is only needed for the
installation and for Google Drive to upload the session PDFs: prescriptions
still go from the doctor to the pharmacy when the internet is down.

**Use only made-up test data while setting up** (patient `TOKEN-TEST-1`,
medicine `Test Medicine 10mg`). Session PDFs are never deleted, so anything
you send while testing stays in the archive.

## What you need

- The pharmacy PC: Windows 10 or 11, plugged in, on the clinic network
  (a network cable is best; WiFi works).
- A Windows **administrator** account, and the pharmacist's own Windows
  user **with a password**. The server runs as the pharmacist's user so it
  can save PDFs into their Google Drive. (A Windows service cannot run as a
  user without a password.)
- The clinic's Google account for the archive.
- The router's admin password (or someone who has it).
- The app folder (`e-prescription`), e.g. from a USB stick or a zip file.
- The doctor's iPad, on the same WiFi as the PC.

## 1. Give the PC a fixed address on the network

The iPad finds the server by the PC's address (like `192.168.1.20`). If the
router hands the PC a different address tomorrow, the iPad loses it. A
**DHCP reservation** tells the router to always give this PC the same one.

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

Session PDFs (and backups) are saved into a folder that Google Drive copies
to the cloud. **Mirror** mode keeps a real copy of the files on the PC, so
the server can always write to it, even offline.

1. Sign in to Windows as the **pharmacist's user**.
2. Download and install **Google Drive for Desktop** from
   <https://www.google.com/drive/download/> and sign in with the clinic's
   Google account.
3. Click the Drive icon in the taskbar > **gear icon > Preferences >
   Google Drive** and choose **Mirror files**. Note the folder it shows,
   usually `C:\Users\<pharmacist>\My Drive`. Click **Save**.
4. In File Explorer, open that `My Drive` folder and create a folder named
   `e-Prescription` in it.

**Check:** put any small file in `My Drive\e-Prescription`; within a minute
it appears at <https://drive.google.com>. Then delete that test file.

## 3. Install Node.js and NSSM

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
   `win64\nssm.exe` from the zip into the app's `deploy` folder in step 4.)
3. **Close this window and open a new Terminal (Admin)**, so it sees the
   new programs.

**Check:** `node --version` shows `v22` or newer; `nssm version` shows NSSM.

## 4. Copy the app to the PC

Copy the `e-prescription` folder to `C:\e-prescription`.

- Not into `Program Files` (the server needs to write its data there).
- Not into the Google Drive folder (the database must not be synced while
  in use; backups go to Drive instead, see "Backups").

## 5. Settings, PINs and installation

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
     Give the doctor PIN only to the doctor, and the pharmacy PIN only to
     the pharmacy staff.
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
PINs and all data. **To change the PINs**, run it with `-ChangePins`:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\install.ps1 -ChangePins
```

Changing a PIN signs that screen out on every device.

## 6. Set up the screens

**Pharmacy PC**

1. Open Edge or Chrome at `http://localhost:3000/pharmacy/` and enter the
   pharmacy PIN.
2. Pin the tab or drag the address to the desktop for a shortcut.
3. At the bottom of the page a small grey line shows the server's status,
   e.g. `Server 1.0.0 · running 5 min · database OK · archive folder OK`.
   It turns yellow if something needs attention.
4. Each time the page is opened, click **Start receiving** (this turns on the
   alert sound). Keep the PC's volume up.

**Doctor's iPad**

1. In **Safari**, open the doctor address from step 5 (e.g.
   `http://192.168.1.20:3000/doctor/`) and enter the doctor PIN.
2. Tap the **Share** button > **Add to Home Screen** > name it
   `e-Prescription` > **Add**. The doctor opens it from this icon from now
   on. (The PIN is asked once more the first time it is opened this way.)
3. Handwriting works with the iPad upright (portrait). Typed prescriptions
   work either way.

## 7. Keep the PC awake

If the PC sleeps, the iPad cannot reach it.

1. **Settings > System > Power & battery > Screen and sleep** (Windows 10:
   **Settings > System > Power & sleep**): set **"When plugged in, put my
   device to sleep after"** to **Never**. The screen may still turn off.
2. Or, in the admin Terminal:

   ```powershell
   powercfg /change standby-timeout-ac 0
   powercfg /change hibernate-timeout-ac 0
   ```

3. In **Settings > Windows Update > Advanced options > Active hours**, set
   the clinic's opening hours so updates never restart the PC during a
   session.

After a restart the server starts by itself (before anyone signs in).
**Sign in as the pharmacist** so Google Drive can upload the PDFs.

## 8. Smoke test (5 minutes)

Use only test data. Tick each line.

| # | Do this | You should see |
|---|---|---|
| 1 | Pharmacy PC: open the pharmacy page, click **Start receiving** | Green **Connected**; status line ends with `database OK · archive folder OK` |
| 2 | iPad: open the home-screen icon, tap **Start Session** | The session label, e.g. "Session 1 · started 09:00" |
| 3 | iPad: patient `TOKEN-TEST-1`, medicine `Test Medicine 10mg`, dosage `1 tablet`, tap **Send** | iPad says **Sent RX-…**; within a second the pharmacy shows it with a sound and a notice |
| 4 | iPad: tap **Handwrite**, patient `TOKEN-TEST-2`, write a few words, **Send** | The pharmacy shows the handwriting as a picture |
| 5 | Pharmacy: click **Dispensed** on `TOKEN-TEST-1` | The iPad shows it as **Dispensed** within a second |
| 6 | iPad: turn WiFi off, fill `TOKEN-TEST-3`, tap **Send**; wait 10 s; turn WiFi back on | iPad shows "NOT sent yet…", then **Sent** once WiFi is back; the pharmacy gets it once |
| 7 | Pharmacy: **End Session**, confirm | "Archived as 2026-…_session-1.pdf"; the PDF is in `My Drive\e-Prescription` and soon on drive.google.com |
| 8 | Open the PDF | All three test prescriptions, with the handwriting as a picture |

If every line is ticked, the system is ready.

## Backups

The database and the handwriting images are in `C:\e-prescription\data`.
To copy them to Google Drive (into `My Drive\e-Prescription\backups`, in a
folder named with the date and time), run as the pharmacist (no admin
needed):

```powershell
powershell -ExecutionPolicy Bypass -File C:\e-prescription\deploy\backup.ps1
```

It is safe while the server is running, checks the copy and prints how many
prescriptions it saved. To run it every evening at 9 pm automatically, run
this once in a normal (not admin) Terminal as the pharmacist:

```powershell
schtasks /Create /TN "e-Prescription backup" /SC DAILY /ST 21:00 /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\e-prescription\deploy\backup.ps1"
```

(It runs when the pharmacist is signed in at that time.) The backups contain
patient data, like the session PDFs: keep the Google account secure.

## Updating to a new version

1. Copy the new app files over `C:\e-prescription`. Keep `.env`, `data`
   and `logs` (the new version does not contain them).
2. Run `powershell -ExecutionPolicy Bypass -File .\deploy\install.ps1` in an
   admin Terminal in `C:\e-prescription`. It restarts the service.
3. Do the smoke test.

## If something is wrong

| Problem | What to do |
|---|---|
| The iPad cannot open the page | Is the PC on and awake? Is the iPad on the clinic WiFi (not mobile data)? Has the PC's address changed (`ipconfig`; step 1)? Is the network Private (step 1)? Is the service running: `Get-Service e-prescription` should say **Running**. |
| Status line: **archive folder NOT writable** | Is Google Drive for Desktop running and signed in (taskbar icon)? Does the `ARCHIVE_DIR` folder in `.env` exist? Prescriptions still work, and the PDF is written when the folder is back. |
| Status line: **database NOT OK** | Restart the service: `Restart-Service e-prescription` (admin Terminal). If it stays, call support. |
| Pharmacy page shows **Reconnecting…** | The service is stopped or restarting. Admin Terminal: `Start-Service e-prescription`. |
| The service does not start | Has the pharmacist's Windows password changed? Run the installer again. Otherwise look at `C:\e-prescription\logs\service.log`. |
| Forgot a PIN | Run the installer with `-ChangePins` (step 5). |
| Changed a setting in `.env` | Restart the service: `Restart-Service e-prescription` (admin Terminal). |

The server's own check is at `http://localhost:3000/health` on the PC.

## Uninstalling

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\uninstall.ps1
```

This removes the service and the firewall rule only. The data, the PDFs,
the backups and `.env` are kept. To remove everything, make a backup first,
then delete `C:\e-prescription` by hand.
