$ErrorActionPreference = 'Stop'

$SkillSource = Split-Path -Parent $PSScriptRoot
$SkillName = Split-Path -Leaf $SkillSource

$Targets = @(
    (Join-Path $env:USERPROFILE '.agents\skills')
)

$ClaudeBase = Join-Path $env:USERPROFILE '.claude'
if (Test-Path $ClaudeBase) {
    $Targets += (Join-Path $ClaudeBase 'skills')
}

foreach ($Base in $Targets) {
    New-Item -ItemType Directory -Force -Path $Base | Out-Null
    $LegacyDest = Join-Path $Base 'ai-minigame-publisher'
    if ($SkillName -ne 'ai-minigame-publisher' -and (Test-Path $LegacyDest)) {
        Remove-Item -Recurse -Force $LegacyDest
        Write-Host "[Migrated] Removed legacy 'ai-minigame-publisher' -> upgraded to '$SkillName'"
    }
    $Dest = Join-Path $Base $SkillName
    if (Test-Path $Dest) {
        Remove-Item -Recurse -Force $Dest
    }
    Copy-Item -Recurse -Force $SkillSource $Dest
    Write-Host "[OK] Installed '$SkillName' -> $Dest"
}

$MainScript = Join-Path (Join-Path $Targets[0] $SkillName) 'scripts\publish.mjs'
$DefaultWs = Join-Path $env:USERPROFILE 'easygame-workspace'
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1) Visual Studio UI          : node `"$MainScript`" studio --workspace `"$DefaultWs`""
Write-Host "  2) Inspect local environment : node `"$MainScript`" doctor"
Write-Host "  3) Auto-install missing CLIs : node `"$MainScript`" setup --preset cli-auto --yes"

$SkipLaunch = ($env:NO_OPEN_STUDIO -eq '1') -or ($env:CI -eq 'true')
if (-not $SkipLaunch) {
    $NodeBin = Get-Command node -ErrorAction SilentlyContinue
    if ($NodeBin) {
        New-Item -ItemType Directory -Force -Path $DefaultWs | Out-Null
        Write-Host "[OK] Launching EasyGame Visual Studio..."
        Start-Process -FilePath $NodeBin.Source -ArgumentList @($MainScript, 'studio', '--workspace', $DefaultWs)
    }
}
