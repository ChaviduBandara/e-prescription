#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Installs or updates the e-Prescription server on the pharmacy PC.

.DESCRIPTION
    Safe to run again at any time (after copying a new version, or to change
    the PINs with -ChangePins). Each run:
      1. checks Node.js and NSSM,
      2. creates .env from deploy\.env.example if missing and asks for any
         PIN that is not set, then checks every setting,
      3. stops the service, installs the app's packages (npm ci --omit=dev),
      4. creates the data, logs and archive folders,
      5. allows TCP <PORT> in through Windows Firewall on Private networks only,
      6. installs or updates the Windows service (NSSM), running as the
         pharmacist's Windows user, starts it and checks /health.
    Nothing in the data folder or the archive folder is ever deleted.
    See docs\INSTALL.md.

.PARAMETER ChangePins
    Ask for new doctor and pharmacy PINs even if they are already set.

.PARAMETER ServiceUser
    The Windows account the service runs as. Default: the current user.
    It must be the user that Google Drive for Desktop runs under, so the
    service can write into the Drive folder.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\deploy\install.ps1
#>
[CmdletBinding()]
param(
    [switch]$ChangePins,
    [string]$ServiceUser = "$env:USERDOMAIN\$env:USERNAME"
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Write-Host "e-Prescription install, app folder: $AppRoot"

# ---- 1. Node.js and NSSM -----------------------------------------------------

Write-Step 'Checking Node.js and NSSM'
$node = Get-NodePath
Write-Ok "Node.js $((& $node --version).Trim()) at $node"
$nssm = Get-NssmPath
Write-Ok "NSSM at $nssm"
$npm = Join-Path (Split-Path -Parent $node) 'npm.cmd'
if (-not (Test-Path -LiteralPath $npm)) {
    $npmCommand = Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $npmCommand) { Stop-WithError 'npm was not found. Reinstall Node.js from https://nodejs.org.' }
    $npm = $npmCommand.Source
}

# ---- 2. Settings (.env) ------------------------------------------------------

Write-Step 'Checking the settings (.env)'
if (-not (Test-Path -LiteralPath $EnvFile)) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '.env.example') -Destination $EnvFile
    Write-Ok "Created $EnvFile from deploy\.env.example"
}
$settings = Get-AppSettings -NodePath $node
if ($ChangePins -or -not $settings.doctorPinSet -or -not $settings.pharmacyPinSet) {
    Write-Host '    The PINs unlock the doctor screen (iPad) and the pharmacy screen.'
    $doctorPin = Read-Pin -Label 'DOCTOR'
    $pharmacyPin = Read-Pin -Label 'PHARMACY' -MustDifferFrom $doctorPin
    Set-EnvValue -Path $EnvFile -Name 'DOCTOR_PIN' -Value $doctorPin
    Set-EnvValue -Path $EnvFile -Name 'PHARMACY_PIN' -Value $pharmacyPin
    $doctorPin = $null
    $pharmacyPin = $null
    Write-Ok 'PINs saved in .env'
    $settings = Get-AppSettings -NodePath $node
}
foreach ($warning in $settings.warnings) { Write-Warn $warning }
if (-not $settings.ok) {
    foreach ($problem in $settings.problems) { Write-Host "    - $problem" -ForegroundColor Red }
    Stop-WithError "Fix the settings above in $EnvFile (open it with Notepad), then run this again."
}
Write-Ok "Port $($settings.port), data folder $($settings.dataDir)"
Write-Ok "Archive folder $($settings.archiveDir)"
$port = [int]$settings.port

# ---- 3. Packages ---------------------------------------------------------------

Write-Step 'Installing the app packages (npm ci --omit=dev; needs internet this once)'
Stop-AppService # its files are in use while it runs
Push-Location $AppRoot
try {
    Invoke-Native -FilePath $npm -ArgumentList @('ci', '--omit=dev', '--no-audit', '--no-fund')
} finally {
    Pop-Location
}
Write-Ok 'Packages installed'

# ---- 4. Folders and file permissions ---------------------------------------------

Write-Step 'Creating folders'
$logsDir = Join-Path $AppRoot 'logs'
foreach ($dir in @($settings.dataDir, $logsDir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    # The service account must be able to write here.
    Invoke-Native -FilePath 'icacls.exe' -ArgumentList @($dir, '/grant', "${ServiceUser}:(OI)(CI)M", '/Q')
    Write-Ok $dir
}
$archiveParent = Split-Path -Parent $settings.archiveDir
if (Test-Path -LiteralPath $settings.archiveDir) {
    Write-Ok "$($settings.archiveDir) (exists)"
} elseif (Test-Path -LiteralPath $archiveParent) {
    New-Item -ItemType Directory -Force -Path $settings.archiveDir | Out-Null
    Write-Ok "$($settings.archiveDir) (created)"
} else {
    Write-Warn "$archiveParent does not exist. Set up Google Drive for Desktop (docs\INSTALL.md step 2); session PDFs wait until the folder exists."
}
# .env holds the PINs: only the service account (which may also edit it),
# administrators and the system may read it.
Invoke-Native -FilePath 'icacls.exe' -ArgumentList @($EnvFile, '/inheritance:r', '/grant:r', "${ServiceUser}:M", '*S-1-5-32-544:F', '*S-1-5-18:F', '/Q')
Write-Ok '.env readable only by the service account and administrators'

# ---- 5. Firewall -----------------------------------------------------------------

Write-Step "Allowing TCP $port in through Windows Firewall (Private networks only)"
Get-NetFirewallRule -Name $FirewallRuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -Name $FirewallRuleName -DisplayName "e-Prescription (TCP $port, Private networks)" `
    -Description 'Lets the doctor tablet reach the e-Prescription server on the clinic WiFi.' `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
Write-Ok "Firewall rule '$FirewallRuleName'"
$public = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' })
foreach ($network in $public) {
    Write-Warn ("The network '$($network.Name)' ($($network.InterfaceAlias)) is set to Public, so the iPad cannot reach this PC. " +
        'Make it Private: Settings > Network & internet > (the network) > Private network. See docs\INSTALL.md step 1.')
}

# ---- 6. Windows service ------------------------------------------------------------

Write-Step "Installing the '$ServiceName' Windows service (runs as $ServiceUser)"
$credential = Get-Credential -UserName $ServiceUser -Message "Windows password for $ServiceUser. The service runs as this user so it can write to Google Drive."
if (-not $credential) { Stop-WithError 'No password given; the service was not installed.' }
$password = $credential.GetNetworkCredential().Password
if (-not $password) { Stop-WithError "$ServiceUser has no Windows password. A service cannot run as a user without one: set a password (Settings > Accounts > Sign-in options) and run this again." }

if (-not (Get-AppService)) {
    Invoke-Native -FilePath $nssm -ArgumentList @('install', $ServiceName, $node)
}
$logFile = Join-Path $logsDir 'service.log'
$serviceSettings = @(
    @('Application', $node),
    # Reads .env from the app folder each time the service starts.
    @('AppParameters', '--env-file=.env server.js'),
    @('AppDirectory', $AppRoot),
    @('DisplayName', 'e-Prescription Server'),
    @('Description', 'Doctor-to-pharmacy e-Prescription server (http://localhost:' + $port + '/pharmacy/).'),
    @('Start', 'SERVICE_AUTO_START'),
    @('AppStdout', $logFile),
    @('AppStderr', $logFile),
    @('AppRotateFiles', '1'),
    @('AppRotateOnline', '1'),
    @('AppRotateBytes', '5242880'),
    # Stopping sends Ctrl+C. The server closes connections, finishes a PDF
    # being written and closes the database (at most 10 s); allow 15 s.
    @('AppStopMethodConsole', '15000'),
    # If it ever exits by itself, start it again after 5 s.
    @('AppExit', 'Default', 'Restart'),
    @('AppRestartDelay', '5000')
)
foreach ($setting in $serviceSettings) {
    Invoke-Native -FilePath $nssm -ArgumentList (@('set', $ServiceName) + $setting)
}
Invoke-Native -FilePath $nssm -ArgumentList @('set', $ServiceName, 'ObjectName', $ServiceUser, $password)
$password = $null
Write-Ok 'Service configured'

Write-Step 'Starting the service'
Start-Service -Name $ServiceName -ErrorAction SilentlyContinue
$health = $null
for ($i = 0; $i -lt 30 -and -not $health; $i++) {
    Start-Sleep -Seconds 1
    try {
        $health = Invoke-RestMethod -Uri "http://localhost:$port/health" -UseBasicParsing -TimeoutSec 2
    } catch {
        $health = $null
    }
}
if (-not $health) {
    Write-Host "    Service status: $((Get-AppService).Status)" -ForegroundColor Red
    if (Test-Path -LiteralPath $logFile) {
        Write-Host '    Last lines of the log:'
        Get-Content -LiteralPath $logFile -Tail 15 | ForEach-Object { Write-Host "      $_" }
    }
    Stop-WithError ('The server did not answer. If the service did not start, the Windows password may be wrong ' +
        '(run this again), or see logs\service.log and docs\INSTALL.md "If something is wrong".')
}
Write-Ok "Server $($health.version) answering: status $($health.status), database OK: $($health.database.ok), archive folder writable: $($health.archive.writable)"
if ($health.status -ne 'ok') { Write-Warn 'The archive folder cannot be written. Check Google Drive for Desktop (docs\INSTALL.md step 2).' }

# ---- Done ------------------------------------------------------------------------------

$addresses = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    ForEach-Object { $_.IPAddress })
Write-Host ''
Write-Host 'Installed.' -ForegroundColor Green
Write-Host "  Pharmacy screen (this PC):  http://localhost:$port/pharmacy/"
foreach ($address in $addresses) { Write-Host "  Doctor screen (iPad):       http://${address}:$port/doctor/" }
Write-Host '  Next: docs\INSTALL.md steps 6 to 8 (iPad, sleep settings, smoke test).'
