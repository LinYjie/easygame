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
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1) Visual Studio UI          : node `"$MainScript`" studio"
Write-Host "  2) Inspect local environment : node `"$MainScript`" doctor"
Write-Host "  3) Auto-install missing CLIs : node `"$MainScript`" setup --preset cli-auto --yes"
