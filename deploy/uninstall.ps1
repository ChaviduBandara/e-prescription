#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Removes the e-Prescription Windows service and its firewall rule.

.DESCRIPTION
    Keeps everything else: the data folder (database and handwriting
    images), the archive PDFs, .env and the logs. Prescriptions are never
    deleted. To remove the app completely, run deploy\backup.ps1 first, then
    delete the app folder by hand. Safe to run more than once.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\deploy\uninstall.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Write-Step "Removing the '$ServiceName' service"
if (Get-AppService) {
    Stop-AppService
    # sc.exe works whether or not NSSM is still installed.
    Invoke-Native -FilePath 'sc.exe' -ArgumentList @('delete', $ServiceName)
    Write-Ok 'Service removed'
} else {
    Write-Ok 'No service installed'
}

Write-Step "Removing the firewall rule '$FirewallRuleName'"
$rule = Get-NetFirewallRule -Name $FirewallRuleName -ErrorAction SilentlyContinue
if ($rule) {
    $rule | Remove-NetFirewallRule
    Write-Ok 'Firewall rule removed'
} else {
    Write-Ok 'No firewall rule'
}

Write-Host ''
Write-Host 'Uninstalled. Kept (not deleted):' -ForegroundColor Green
Write-Host "  - the data folder, the archive PDFs and backups, $EnvFile and $(Join-Path $AppRoot 'logs')"
Write-Host '  Run deploy\install.ps1 to install again with the same data.'
