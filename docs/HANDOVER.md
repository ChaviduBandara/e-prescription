# e-Prescription: handover for the clinic

This is for the doctor, the pharmacy staff and whoever looks after the
clinic's computers. It explains what the system does, what to do each day,
what every message on the screens means, and what the clinic still has to
decide. For installing it, see [INSTALL.md](INSTALL.md).

## What the system does

The doctor writes a prescription on the iPad, typed or by hand, and taps
**Send**. A second later it appears on the pharmacy PC with a sound. The
pharmacist prepares the medicine and taps **Dispensed**, and the doctor's
iPad shows it as dispensed. At the end of the day the pharmacist taps **End
Session**: the system saves one PDF of the whole day's prescriptions in the
clinic's Google Drive, and a backup of the database next to it.

- It works on the clinic's own WiFi. **The internet can be down**: only
  the Google Drive upload waits for it.
- **Handwriting stays handwriting.** The pharmacy sees exactly what the
  doctor drew, as a picture. Nothing tries to read it or turn it into text.
- **Nothing is ever deleted.** Every prescription stays in the database,
  and every session has its PDF.
- Each screen has its own **PIN**: one for the doctor's iPad, one for the
  pharmacy PC. Keep them to the people who need them.

| Who | Device | What they use |
|---|---|---|
| Doctor | iPad | The **e-Prescription** icon on the home screen |
| Pharmacy staff | Pharmacy PC | The **e-Prescription** window (it opens by itself) |

## Start of the day

1. **Pharmacy PC:** switch it on and **sign in to Windows** as the
   pharmacist. e-Prescription opens by itself (a blue cross icon by the
   clock shows it is running).
2. Enter the **pharmacy PIN**, then click **Start receiving**. This turns
   on the alert sound. Keep the volume up.
3. Look at the grey line at the bottom of the screen. It should end with
   **database OK · archive folder OK**. If it is yellow, see the table below.
4. **iPad:** check it is on the **clinic WiFi** (not the guest WiFi, not
   mobile data). Open the **e-Prescription** icon. The pharmacy screen
   should now say **Doctor's iPad connected**.
5. **Doctor:** tap **Start Session**.

## During the day

- **Doctor:** type the patient ID or token, choose **Typed** or
  **Handwrite**, fill it in, tap **Send**. Wait for **Sent RX-…**. Only
  then has the pharmacy got it. Hold the iPad **upright** to write by hand.
- **Pharmacy:** each new prescription plays a sound and shows a blue strip
  at the top. Click the strip (or **OK**) to hide it. Tap a handwritten
  prescription to see it full screen. When the medicine is ready, click
  **Dispensed**.
- **Closing the pharmacy window does not stop the system.** It keeps
  running in the tray (the blue cross icon by the clock) and the iPad can
  still send. Click the icon to open the window again. Do **not** choose
  **Quit** during the day.

## End of the day

1. **Pharmacy:** when the last patient is done, click **End Session**
   (top right) and confirm. If some prescriptions are not marked Dispensed,
   it says so: check them first.
2. The screen says **Session … ended at …. Archived as
   YYYY-MM-DD_session-N.pdf.** That PDF is now in the Google Drive folder,
   and a backup has been made next to it (automatically).
3. Leave the PC **on and signed in** for a few minutes, so Google Drive can
   upload the PDF and the backup. **Google Drive only uploads while someone
   is signed in to Windows.**
4. You may then shut the PC down as usual. e-Prescription closes itself
   cleanly. (If you choose **Quit** from the tray, it asks first, because the
   iPad cannot send until the app is started again.)

## What the screens tell you, and what to do

### On the doctor's iPad

| You see | It means | What to do |
|---|---|---|
| **Connected** (top right, green) | All good. | Nothing. |
| **Reconnecting…** and a red strip *"Reconnecting to the pharmacy PC…"* | The iPad cannot reach the pharmacy PC right now. | Check the iPad is on the clinic WiFi and the PC is on. You may keep working: a prescription sent now waits and goes by itself. |
| **Sent RX-… (TOKEN-…)** | The pharmacy PC has saved it. | Nothing. Go on to the next patient. |
| *"NOT sent yet: no connection to the pharmacy PC. It will send by itself when the connection is back. Keep this page open."* | It is waiting on the iPad, not at the pharmacy yet. | Keep the page open. Fix the WiFi if you can. It is sent once, by itself, when the connection is back. |
| *"No reply from the pharmacy PC yet. Trying again by itself; it will not be sent twice."* | The PC is slow to answer. | Wait. It cannot arrive twice. |
| *"…This waiting send will be lost if the page is reloaded."* | The iPad's storage is full, so the waiting prescription is only kept while the page stays open. | Do not reload or close the page until it says **Sent**. |
| *"The session ended before this was sent. Start a new session and send again."* | The pharmacy ended the session while this one was still waiting. It was **not** saved. | Tap **Start Session**, then **Send** again (it is still filled in). |
| *"Patient ID or token number is required."* / *"Draw the prescription before sending."* | Something is missing. | Fill it in, then **Send**. |
| *"Rotate back to portrait to continue."* | The iPad was turned sideways while handwriting. The drawing is kept. | Turn the iPad upright. |
| *"The pharmacy ended session N at …"* | The day's session is closed. | Tap **Start Session** for the next one. |
| *"Wrong PIN. N tries left."* / *"Too many wrong PINs. Try again in N seconds."* | A wrong PIN. After 5 wrong tries, that iPad must wait a minute. | Wait, then type the right PIN. |

### On the pharmacy PC

| You see | It means | What to do |
|---|---|---|
| *"Ready to receive prescriptions?"* and **Start receiving** | The window was just opened. | Click **Start receiving** (it turns on the sound). |
| Blue strip *"New prescription RX-… for TOKEN-…"* | A new prescription arrived. | Click it or **OK** after you have seen it. |
| *"Sound is blocked. Click here to turn on alerts."* | The alert sound could not play. | Click it. Check the volume. |
| **Doctor's iPad connected** / **not connected** | Whether the iPad is linked right now. | If *not connected* while the doctor is working, check the iPad's WiFi. |
| **Reconnecting…** and *"Reconnecting to the server…"* | The pharmacy window lost the server. | Wait a few seconds. If it stays, quit the app from the tray and open it again from the Start menu. |
| *"This PC's address changed. The doctor's iPad must reconnect."* | The router gave the PC a new address. | Click **Show the QR code** and scan it with the iPad (INSTALL.md A6). Ask whoever looks after the router to fix the address reservation. |
| *"Loading prescription image…"* | A handwritten prescription is still loading. | Wait. It is never shown half-loaded. |
| *"Image failed to load"* and **Retry** | The picture could not be loaded. | Click **Retry**. Never guess what it said. Ask the doctor if it stays. |
| *"Offline: NOT marked dispensed…"* / *"No reply from the server…"* on a card | **Dispensed** did not get through. | Wait for **Connected**, then click **Dispensed** again. |
| Yellow strip *"The PDF archive for session N could not be saved: … Retrying automatically … The prescriptions are safe in the database."* | The day's PDF could not be written to the Google Drive folder yet. | Check that Google Drive for Desktop is running and signed in. It retries by itself and the strip goes away when it works. |
| Bottom line yellow: **archive folder NOT writable** | Same cause: the Google Drive folder is missing or locked. | Start Google Drive for Desktop and sign in. Prescriptions still work in the meantime. |
| Bottom line: **database NOT OK** | The database is not answering. | Quit the app from the tray and start it again. If it stays, call support. |
| *"Too many wrong PINs for this screen. Try again in … seconds."* | Many wrong PINs were tried, maybe by someone guessing. | Wait 5 minutes. If it happens again, change the PINs (Settings) and tell support. |

### Windows from the app itself

| You see | It means | What to do |
|---|---|---|
| **e-Prescription is not running** (red and green boxes) | The app could not start. The red box says why; the green box says **your prescriptions are not lost** and where they are. | Do what the green box says, then click **Try again**. If it stays, call support. **Never** reinstall or set it up again to get past it. |
| **Quit e-Prescription?** | Someone chose Quit. | Choose **Keep running** during clinic hours. |
| **e-Prescription is still running** (a note by the clock) | The window was closed; the system still works. | Nothing. |
| **Backup saved** / **Backup FAILED** | After **Back up now** in the tray. | If it failed, check Google Drive is running, then try again. |

## Backups and where things are

- **Session PDFs:** `My Drive\e-Prescription\YYYY-MM-DD_session-N.pdf`,
  one per session, copied to the clinic's Google Drive.
- **Backups:** `My Drive\e-Prescription\backups\data-<date>_<time>`,
  made automatically after every **End Session**, and whenever someone
  chooses **Back up now** in the tray. The newest **30** are kept. The tray's
  **Settings** shows when the last backup was made, or if it failed.
- **The live database** is on the pharmacy PC in
  `%LOCALAPPDATA%\e-Prescription\data`. Do not open, move or copy it by
  hand. To restore from a backup, call support.
- PDFs and backups contain patient information. See "Privacy decisions"
  below about who may open them.

## If the iPad is lost or stolen

Change the doctor PIN **at once**: tray icon > **Settings** > enter the
pharmacy PIN > **Change the doctor PIN** > type the new one twice > **Save**.
Every screen is logged out, including the lost iPad, and only the new PIN
works. Then log in again on the pharmacy PC and on the replacement iPad.

## Who to call

**Fill this in before the clinic starts using the system.**

| For | Name | Phone | When |
|---|---|---|---|
| e-Prescription support (the app, the PC set-up) | [support name] | [phone] | [hours] |
| The clinic's Google account (Drive, passwords) | [clinic contact] | [phone] | |
| The router and WiFi (addresses, WiFi password) | [clinic contact or provider] | [phone] | |

When you call, say what the screen shows (the exact words, or a photo of
the screen). The app's log is `%LOCALAPPDATA%\e-Prescription\logs\app.log`
(it holds prescription numbers but no patient details).

## Privacy decisions the clinic still has to make

The system keeps patient IDs and prescriptions, and copies the session PDFs
and backups to Google Drive. These are the clinic's decisions, not the
software's. Write each answer here and keep it with the clinic's records.

| Decision | Questions to answer | Decided |
|---|---|---|
| **Who may open the Drive folder** | Which named people may open `My Drive\e-Prescription` (the PDFs and backups)? Who holds the clinic's Google password and 2-Step Verification? (Never share the folder by link.) | [ ] |
| **How long records are kept** | How many years are session PDFs, backups and the database kept? Who removes old ones when that time is up? (The app itself never deletes a prescription or a PDF; it keeps the newest 30 backups.) | [ ] |
| **Telling patients** | Are patients told that their prescription is recorded electronically and stored in Google Drive? How: a notice at reception, a sentence on a form? Who answers their questions? | [ ] |
| **Who is responsible** | Who in the clinic answers for this data (requests from patients, a lost iPad, a mistake)? | [ ] |

**The law:** Sri Lanka's **Personal Data Protection Act, No. 9 of 2022**
covers health information as special-category personal data. Its core
provisions (Part I, Part III, and sections 2 and 3) are scheduled to apply
from **1 January 2027** (Gazette Extraordinary No. 2498/16). The clinic
should confirm what this means for it with its legal adviser or the Data
Protection Authority (<https://www.dpa.gov.lk>), and make the decisions
above before that date.
