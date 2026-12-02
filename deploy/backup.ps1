#Requires -Version 5.1
<#
.SYNOPSIS
    Copies the e-Prescription data folder to a dated folder in the archive
    location (ARCHIVE_DIR\backups\data-YYYY-MM-DD_HHMMSS).

.DESCRIPTION
    Safe while the server is running. The database is copied with SQLite's
    online backup and checked; the handwriting images are copied as they
    are. The session secret is not copied (after a restore, the screens just
    ask for the PIN again). The archive folder is the Google Drive folder, so
    Drive keeps a copy off the PC. Does not need administrator rights: run
    it as the pharmacist's Windows user. See docs\INSTALL.md "Backups".

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\deploy\backup.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not (Test-Path -LiteralPath $EnvFile)) { Stop-WithError "No settings file at $EnvFile. Run deploy\install.ps1 first." }
$node = Get-NodePath

Write-Step 'Backing up the data folder'
$saved = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    & $node "--env-file=$EnvFile" (Join-Path $AppRoot 'scripts\backup.js') | Out-Host
    $code = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $saved
}
if ($code -ne 0) { Stop-WithError 'The backup failed (see the message above). Nothing was changed in the data folder.' }
Write-Host 'Backup done.' -ForegroundColor Green
