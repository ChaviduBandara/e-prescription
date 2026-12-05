# Shared helpers for install.ps1, uninstall.ps1 and backup.ps1.
# Dot-source it:  . (Join-Path $PSScriptRoot 'common.ps1')
# Written for Windows PowerShell 5.1, which every Windows 10/11 PC has.

$AppRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $AppRoot '.env'
$ServiceName = 'e-prescription'
$FirewallRuleName = 'e-Prescription-HTTP-In'
# The oldest Node.js the server runs on (zlib.crc32 for the handwriting
# checks). Keep in step with src/node-version.js and package.json "engines".
$MinNodeVersion = [version]'22.2.0'

function Write-Step {
    param([string]$Text)
    Write-Host ''
    Write-Host "==> $Text" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Text)
    Write-Host "    OK: $Text" -ForegroundColor Green
}

function Write-Warn {
    param([string]$Text)
    Write-Host "    WARNING: $Text" -ForegroundColor Yellow
}

function Stop-WithError {
    param([string]$Text)
    Write-Host ''
    Write-Host "ERROR: $Text" -ForegroundColor Red
    exit 1
}

# Runs a program and shows its output. Stops the script if it fails.
# (Native programs write warnings to stderr; that alone is not a failure.)
function Invoke-Native {
    param([string]$FilePath, [string[]]$ArgumentList)
    $saved = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $FilePath @ArgumentList | Out-Host
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $saved
    }
    if ($code -ne 0) {
        Stop-WithError "'$(Split-Path -Leaf $FilePath) $($ArgumentList -join ' ')' failed (exit code $code)."
    }
}

# Why a `node --version` answer (e.g. 'v22.1.0' or 'v22.12.0-nightly') is
# too old, or $null if it is new enough. Compares the full version.
function Get-NodeVersionProblem {
    param([string]$Version)
    $text = $Version.Trim().TrimStart('v').Split('-')[0].Split('+')[0]
    $parsed = $null
    if (-not [version]::TryParse($text, [ref]$parsed)) {
        return "Node.js reported the version '$Version', which could not be read. Install Node.js $MinNodeVersion or newer (the current LTS) from https://nodejs.org."
    }
    if ($parsed -lt $MinNodeVersion) {
        return "Node.js $Version is too old: e-Prescription needs $MinNodeVersion or newer. Install the current Node.js LTS from https://nodejs.org, then open a NEW PowerShell window and run this again."
    }
    return $null
}

# The full path of node.exe, after checking its version.
function Get-NodePath {
    $command = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $command) {
        Stop-WithError "Node.js is not installed (or not on PATH). Install Node.js $MinNodeVersion or newer (the current LTS) from https://nodejs.org, then open a NEW PowerShell window and run this again."
    }
    $problem = Get-NodeVersionProblem -Version (& $command.Source --version)
    if ($problem) { Stop-WithError $problem }
    return $command.Source
}

# nssm.exe from PATH, or deploy\nssm.exe.
function Get-NssmPath {
    $command = Get-Command nssm.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { return $command.Source }
    $local = Join-Path $PSScriptRoot 'nssm.exe'
    if (Test-Path -LiteralPath $local) { return $local }
    Stop-WithError ("NSSM is not installed. Run:  winget install --id NSSM.NSSM  then open a NEW PowerShell window " +
        "as administrator and run this again. (Or copy the 64-bit nssm.exe into the deploy folder.)")
}

# The settings the server will run with, read from .env by Node itself
# (scripts\check-config.js), so this script sees exactly what the server
# sees. Never contains the PINs.
function Get-AppSettings {
    param([string]$NodePath)
    $script = Join-Path $AppRoot 'scripts\check-config.js'
    $saved = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $json = & $NodePath "--env-file=$EnvFile" $script
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $saved
    }
    if ($code -ne 0) { Stop-WithError "Could not read the settings in $EnvFile (exit code $code)." }
    return (($json | Out-String) | ConvertFrom-Json)
}

# Sets NAME=value in .env, replacing the line if it is there, keeping every
# other line. Saved as UTF-8 without a byte-order mark, which Node expects.
function Set-EnvValue {
    param([string]$Path, [string]$Name, [string]$Value)
    $lines = @()
    if (Test-Path -LiteralPath $Path) { $lines = @(Get-Content -LiteralPath $Path -Encoding UTF8) }
    $pattern = '^\s*' + [regex]::Escape($Name) + '\s*='
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match $pattern) {
            $lines[$i] = "$Name=$Value"
            $found = $true
        }
    }
    if (-not $found) { $lines += "$Name=$Value" }
    [System.IO.File]::WriteAllLines($Path, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))
}

# Asks for a PIN twice without showing it. Digits only, 4 to 12, so it is
# easy to type on the iPad and safe in .env (no # or quotes).
function Read-Pin {
    param([string]$Label, [string]$MustDifferFrom = '')
    while ($true) {
        $first = Read-PlainSecret "Enter the $Label PIN (4 to 12 digits)"
        if ($first -notmatch '^\d{4,12}$') {
            Write-Warn 'Use 4 to 12 digits only.'
            continue
        }
        if ($MustDifferFrom -and $first -eq $MustDifferFrom) {
            Write-Warn 'The doctor and pharmacy PINs must be different.'
            continue
        }
        $second = Read-PlainSecret "Type the $Label PIN again"
        if ($first -ne $second) {
            Write-Warn 'The two PINs did not match. Try again.'
            continue
        }
        return $first
    }
}

function Read-PlainSecret {
    param([string]$Prompt)
    $secure = Read-Host -Prompt $Prompt -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Get-AppService {
    return Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
}

# Stops the service if it is running and waits until it has stopped.
function Stop-AppService {
    $service = Get-AppService
    if (-not $service -or $service.Status -eq 'Stopped') { return }
    Write-Host "    Stopping the $ServiceName service..."
    Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
    try {
        $service.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    } catch {
        Stop-WithError "The $ServiceName service did not stop within 30 seconds. Restart the PC and run this again."
    }
}
