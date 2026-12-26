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
Write-Host "  1) Inspect local environment : node `"$MainScript`" doctor"
Write-Host "  2) Auto-install missing CLIs : node `"$MainScript`" setup --preset cli-auto --yes"
Write-Host "  3) Ask your AI agent         : 一键发布我的小游戏"
