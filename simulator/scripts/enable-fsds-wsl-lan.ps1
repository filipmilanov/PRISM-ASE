#!/usr/bin/env pwsh
[CmdletBinding()]
param(
    [ValidateSet('Auto', 'Mirrored', 'PortProxy')]
    [string]$Mode = 'Auto',

    [ValidateRange(1, 65535)]
    [int[]]$Ports = @(7447, 41451),

    [string]$ListenAddress = '0.0.0.0',

    [string]$RemoteAddress = 'LocalSubnet',

    [ValidateSet('Any', 'Domain', 'Private', 'Public')]
    [string]$FirewallProfile = 'Private',

    [string]$DistroName,

    [switch]$Undo,

    [switch]$RestartWsl
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$WslCreatorId = '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}'
$WslConfigPath = Join-Path $env:USERPROFILE '.wslconfig'
$RulePrefix = 'FSDS-WSL-LAN'

function Assert-Admin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    $isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $isAdmin) {
        throw 'Run this script from an elevated PowerShell session.'
    }
}

function Get-WslIpv4Address {
    param(
        [string]$Name
    )

    $args = @()
    if ($Name) {
        $args += @('-d', $Name)
    }
    $args += 'hostname'
    $args += '-I'

    $raw = & wsl.exe @args 2>$null
    if (-not $raw) {
        throw 'Unable to query the WSL IPv4 address.'
    }

    $match = [regex]::Matches($raw -join ' ', '\b\d{1,3}(?:\.\d{1,3}){3}\b') | Select-Object -First 1
    if (-not $match) {
        throw "Unable to parse a WSL IPv4 address from: $raw"
    }

    return $match.Value
}

function Get-WslVersionText {
    $version = & wsl.exe --version 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $version) {
        return 'Unavailable; this Windows build may use legacy WSL version reporting.'
    }

    return ($version -join '; ')
}

function Get-FirewallProfileValue {
    if ($FirewallProfile -eq 'Any') {
        return 'Any'
    }

    return $FirewallProfile
}

function Write-WslConfigMirrored {
    $content = "[wsl2]`r`nnetworkingMode=mirrored`r`n"

    if (Test-Path $WslConfigPath) {
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $backupPath = "${WslConfigPath}.bak.${stamp}"
        Copy-Item -Path $WslConfigPath -Destination $backupPath
        Write-Host "Backed up existing .wslconfig to $backupPath"

        $lines = Get-Content -Path $WslConfigPath
        if ($lines.Count -gt 0) {
            $result = New-Object System.Collections.Generic.List[string]
            $inWsl2 = $false
            $seenWsl2 = $false
            $rewroteMode = $false

            foreach ($line in $lines) {
                if ($line -match '^\s*\[([^\]]+)\]\s*$') {
                    if ($inWsl2 -and -not $rewroteMode) {
                        $result.Add('networkingMode=mirrored')
                        $rewroteMode = $true
                    }

                    $inWsl2 = ($Matches[1].Trim().ToLower() -eq 'wsl2')
                    if ($inWsl2) {
                        $seenWsl2 = $true
                    }
                    $result.Add($line)
                    continue
                }

                if ($inWsl2 -and $line -match '^\s*networkingMode\s*=') {
                    if (-not $rewroteMode) {
                        $result.Add('networkingMode=mirrored')
                        $rewroteMode = $true
                    }
                    continue
                }

                $result.Add($line)
            }

            if ($inWsl2 -and -not $rewroteMode) {
                $result.Add('networkingMode=mirrored')
            }

            if (-not $seenWsl2) {
                $result.Add('')
                $result.Add('[wsl2]')
                $result.Add('networkingMode=mirrored')
            }

            $content = ($result -join "`r`n")
        }
    }

    Set-Content -Path $WslConfigPath -Value $content -NoNewline
    Write-Host "Wrote mirrored networking config to $WslConfigPath"
}

function Remove-WslConfigMirrored {
    if (-not (Test-Path $WslConfigPath)) {
        Write-Host "No .wslconfig found at $WslConfigPath"
        return
    }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = "${WslConfigPath}.bak.${stamp}"
    Copy-Item -Path $WslConfigPath -Destination $backupPath
    Write-Host "Backed up existing .wslconfig to $backupPath"

    $lines = Get-Content -Path $WslConfigPath
    $result = New-Object System.Collections.Generic.List[string]
    $inWsl2 = $false
    $removed = $false

    foreach ($line in $lines) {
        if ($line -match '^\s*\[([^\]]+)\]\s*$') {
            $inWsl2 = ($Matches[1].Trim().ToLower() -eq 'wsl2')
            $result.Add($line)
            continue
        }

        if ($inWsl2 -and $line -match '^\s*networkingMode\s*=\s*mirrored\s*$') {
            $removed = $true
            continue
        }

        $result.Add($line)
    }

    if ($removed) {
        Set-Content -Path $WslConfigPath -Value ($result -join "`r`n") -NoNewline
        Write-Host "Removed networkingMode=mirrored from $WslConfigPath"
    } else {
        Write-Host 'No networkingMode=mirrored entry found to remove.'
    }
}

function Remove-FsdsWindowsFirewallRule {
    param(
        [string]$Name,
        [int]$Port
    )

    $removed = $false

    $owned = Get-NetFirewallRule -Name $Name -ErrorAction SilentlyContinue
    if ($owned) {
        Remove-NetFirewallRule -Name $Name
        $removed = $true
    }

    $legacy = Get-NetFirewallRule -DisplayName "FSDS $Port" -ErrorAction SilentlyContinue
    if ($legacy) {
        $legacy | Remove-NetFirewallRule
        $removed = $true
    }

    if ($removed) {
        Write-Host "Removed Windows Firewall rule(s) for port $Port"
    } else {
        Write-Host "No Windows Firewall rule found for port $Port"
    }
}

function Remove-FsdsHyperVFirewallRule {
    param(
        [string]$Name,
        [int]$Port
    )

    if (-not (Get-Command Get-NetFirewallHyperVRule -ErrorAction SilentlyContinue)) {
        Write-Host 'Hyper-V firewall cmdlets are unavailable; skipping Hyper-V firewall cleanup.'
        return
    }

    $removed = $false

    $owned = Get-NetFirewallHyperVRule -Name $Name -ErrorAction SilentlyContinue
    if ($owned) {
        Remove-NetFirewallHyperVRule -Name $Name
        $removed = $true
    }

    $legacy = Get-NetFirewallHyperVRule -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -eq "FSDS $Port" }
    if ($legacy) {
        $legacy | Remove-NetFirewallHyperVRule
        $removed = $true
    }

    if ($removed) {
        Write-Host "Removed Hyper-V firewall rule(s) for port $Port"
    } else {
        Write-Host "No Hyper-V firewall rule found for port $Port"
    }
}

function Remove-FsdsPortProxyRule {
    param(
        [int]$Port
    )

    $null = & netsh interface portproxy delete v4tov4 `
        listenaddress=$ListenAddress `
        listenport=$Port `
        protocol=tcp 2>$null

    if ($LASTEXITCODE -eq 0) {
        Write-Host "Removed portproxy rule for ${ListenAddress}:$Port"
    } else {
        Write-Host "No portproxy rule found for ${ListenAddress}:$Port"
    }
}

function Ensure-WindowsFirewallRule {
    param(
        [string]$Name,
        [int]$Port
    )

    $displayName = "FSDS WSL LAN $Port"
    Get-NetFirewallRule -DisplayName "FSDS $Port" -ErrorAction SilentlyContinue | Remove-NetFirewallRule

    $existing = Get-NetFirewallRule -Name $Name -ErrorAction SilentlyContinue
    if ($existing) {
        Remove-NetFirewallRule -Name $Name
        Write-Host "Replaced Windows Firewall rule: $displayName"
    } else {
        Write-Host "Created Windows Firewall rule: $displayName"
    }

    New-NetFirewallRule `
        -Name $Name `
        -DisplayName $displayName `
        -Direction Inbound `
        -Action Allow `
        -Protocol TCP `
        -LocalPort $Port `
        -RemoteAddress $RemoteAddress `
        -Profile (Get-FirewallProfileValue) | Out-Null
}

function Ensure-HyperVFirewallRule {
    param(
        [string]$Name,
        [int]$Port
    )

    $displayName = "FSDS WSL LAN $Port"
    Get-NetFirewallHyperVRule -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -eq "FSDS $Port" } |
        Remove-NetFirewallHyperVRule

    $existing = Get-NetFirewallHyperVRule -Name $Name -ErrorAction SilentlyContinue
    if ($existing) {
        Remove-NetFirewallHyperVRule -Name $Name
        Write-Host "Replaced Hyper-V firewall rule: $displayName"
    } else {
        Write-Host "Created Hyper-V firewall rule: $displayName"
    }

    New-NetFirewallHyperVRule `
        -Name $Name `
        -DisplayName $displayName `
        -Direction Inbound `
        -VMCreatorId $WslCreatorId `
        -Protocol TCP `
        -LocalPorts $Port `
        -RemoteAddresses $RemoteAddress | Out-Null
}

function Ensure-PortProxyRule {
    param(
        [int]$Port,
        [string]$WslIpv4
    )

    $null = & netsh interface portproxy delete v4tov4 `
        listenaddress=$ListenAddress `
        listenport=$Port `
        protocol=tcp 2>$null

    $null = & netsh interface portproxy add v4tov4 `
        listenaddress=$ListenAddress `
        listenport=$Port `
        connectaddress=$WslIpv4 `
        connectport=$Port `
        protocol=tcp

    if ($LASTEXITCODE -ne 0) {
        throw "Failed to configure portproxy for port $Port."
    }

    Write-Host "Configured portproxy for ${ListenAddress}:$Port -> ${WslIpv4}:$Port"
}

Assert-Admin

$hyperVFirewallAvailable = [bool](Get-Command New-NetFirewallHyperVRule -ErrorAction SilentlyContinue)
$useMirrored = switch ($Mode) {
    'Mirrored' { $true }
    'PortProxy' { $false }
    default { $hyperVFirewallAvailable }
}

Write-Host "FSDS WSL LAN setup"
if ($useMirrored) {
    Write-Host 'Mode: mirrored'
} else {
    Write-Host 'Mode: portproxy'
}
Write-Host "WSL version: $(Get-WslVersionText)"
Write-Host "Ports: $($Ports -join ', ')"
Write-Host "Remote address scope: $RemoteAddress"
Write-Host "Windows Firewall profile: $FirewallProfile"

if ($Undo) {
    foreach ($port in $Ports) {
        Remove-FsdsPortProxyRule -Port $port
        Remove-FsdsWindowsFirewallRule -Name "$RulePrefix-Windows-$port" -Port $port
        Remove-FsdsHyperVFirewallRule -Name "$RulePrefix-HyperV-$port" -Port $port
    }

    Remove-WslConfigMirrored

    if ($RestartWsl) {
        Write-Host 'Stopping WSL so cleanup takes effect...'
        & wsl.exe --shutdown | Out-Null
    } else {
        Write-Host 'Run wsl --shutdown, then start WSL again if mirrored networking was removed.'
    }

    Write-Host ''
    Write-Host 'Result:'
    Write-Host '  - Removed FSDS WSL LAN firewall and portproxy configuration managed by this script.'
    Write-Host '  - Review any .wslconfig backup if you need to restore previous settings.'
    exit 0
}

if ($useMirrored) {
    if (-not $hyperVFirewallAvailable) {
        throw 'Mirrored mode requires the New-NetFirewallHyperVRule cmdlet, which is not available on this system.'
    }

    Write-WslConfigMirrored

    foreach ($port in $Ports) {
        Ensure-HyperVFirewallRule -Name "$RulePrefix-HyperV-$port" -Port $port
    }

    if ($RestartWsl) {
        Write-Host 'Stopping WSL so the .wslconfig change takes effect...'
        & wsl.exe --shutdown | Out-Null
    } else {
        Write-Host 'Run wsl --shutdown, then start WSL again for the .wslconfig change to take effect.'
    }
}
else {
    $wslIpv4 = Get-WslIpv4Address -Name $DistroName
    Write-Host "WSL IPv4: $wslIpv4"

    $service = Get-Service -Name iphlpsvc -ErrorAction SilentlyContinue
    if ($service -and $service.Status -ne 'Running') {
        Start-Service -Name iphlpsvc
    }

    foreach ($port in $Ports) {
        Ensure-PortProxyRule -Port $port -WslIpv4 $wslIpv4
        Ensure-WindowsFirewallRule -Name "$RulePrefix-Windows-$port" -Port $port
    }
}

Write-Host ''
Write-Host 'Result:'
Write-Host '  - Run ./run-fsds-only.sh inside WSL after applying this script.'
Write-Host '  - Connect from other LAN machines to the Windows host IP on ports 7447 and 41451.'
Write-Host '  - If Windows Defender Firewall still blocks access, verify the network profile and rules above.'
