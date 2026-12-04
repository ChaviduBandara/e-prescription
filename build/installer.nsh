; Extra steps for the e-Prescription Windows installer (electron-builder NSIS).
; The installer runs as administrator (perMachine), so it can add the
; Windows Firewall rule the doctor's iPad needs: TCP 3000 to this app only,
; on Private networks only (never Public). The uninstaller removes the rule.
; Neither ever touches the user-data folders (%APPDATA% and %LOCALAPPDATA%
; \e-Prescription), where the prescriptions, database and images live.

!macro customInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="e-Prescription"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="e-Prescription" dir=in action=allow program="$INSTDIR\e-Prescription.exe" enable=yes profile=private protocol=TCP localport=3000'
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="e-Prescription"'
!macroend
