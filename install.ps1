$ErrorActionPreference = 'Stop'

$SkillName = 'ai-minigame-publisher'
$Repo = if ($env:REPO) { $env:REPO } else { 'paipiange2/ai-minigame-publisher' }
$Branch = if ($env:BRANCH) { $env:BRANCH } else { 'main' }

$LocalSource = $null
if ($PSScriptRoot) {
    $Candidate = Join-Path $PSScriptRoot ".agents\skills\$SkillName"
    if (Test-Path (Join-Path $Candidate 'SKILL.md')) {
        $LocalSource = $Candidate
    }
}

$TempDir = $null
try {
    if ($LocalSource) {
        $SourceDir = $LocalSource
    } else {
        $TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("ai-minigame-pub-install-" + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
        $ZipFile = Join-Path $TempDir 'repo.zip'
        $DownloadUrl = "https://github.com/$Repo/archive/refs/heads/$Branch.zip"
        Write-Host "Downloading $DownloadUrl ..."
        Invoke-WebRequest -Uri $DownloadUrl -OutFile $ZipFile -UseBasicParsing
        Expand-Archive -Path $ZipFile -DestinationPath $TempDir -Force
        $Found = Get-ChildItem -Path $TempDir -Directory | ForEach-Object {
            Join-Path $_.FullName ".agents\skills\$SkillName"
        } | Where-Object { Test-Path (Join-Path $_ 'SKILL.md') } | Select-Object -First 1
        if (-not $Found) {
            throw "Failed to locate .agents/skills/$SkillName inside downloaded archive."
        }
        $SourceDir = $Found
    }

    $Targets = @(Join-Path $env:USERPROFILE '.agents\skills')
    if (Test-Path (Join-Path $env:USERPROFILE '.claude')) {
        $Targets += (Join-Path $env:USERPROFILE '.claude\skills')
    }

    foreach ($Base in $Targets) {
        New-Item -ItemType Directory -Force -Path $Base | Out-Null
        $Dest = Join-Path $Base $SkillName
        if (Test-Path $Dest) {
            Remove-Item -Recurse -Force $Dest
        }
        Copy-Item -Recurse -Force $SourceDir $Dest
        Write-Host "[OK] Installed '$SkillName' -> $Dest"
    }

    Write-Host ""
    Write-Host "Done! Open your AI Agent in any mini-game folder and say:"
    Write-Host '  "一键发布我的小游戏"  /  "Publish my mini-game to selected platforms"'
} finally {
    if ($TempDir -and (Test-Path $TempDir)) {
        Remove-Item -Recurse -Force $TempDir
    }
}
