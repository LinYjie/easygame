$ErrorActionPreference = 'Stop'

$SkillName = 'easygame'
$LegacySkillName = 'ai-minigame-publisher'
$Repo = if ($env:REPO) { $env:REPO } else { 'paipiange2/easygame' }
$Branch = if ($env:BRANCH) { $env:BRANCH } else { 'main' }
$Proxy = if ($env:GITHUB_PROXY) { $env:GITHUB_PROXY.TrimEnd('/') + '/' } else { '' }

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
        $RawUrl = "https://github.com/$Repo/archive/refs/heads/$Branch.zip"
        $DownloadUrl = "$Proxy$RawUrl"

        $Downloaded = $false
        try {
            Write-Host "Downloading $DownloadUrl ..."
            Invoke-WebRequest -Uri $DownloadUrl -OutFile $ZipFile -UseBasicParsing -TimeoutSec 30
            Expand-Archive -Path $ZipFile -DestinationPath $TempDir -Force
            $Downloaded = $true
        } catch {
            Write-Warning "ZIP download failed ($($_.Exception.Message)). Trying git clone fallback..."
            $GitBin = Get-Command git -ErrorAction SilentlyContinue
            if ($GitBin) {
                $CloneDir = Join-Path $TempDir 'cloned'
                $CloneUrl = "${Proxy}https://github.com/$Repo.git"
                & $GitBin.Source clone --depth 1 --branch $Branch $CloneUrl $CloneDir
                if ($LASTEXITCODE -eq 0) {
                    $Downloaded = $true
                }
            }
        }

        if (-not $Downloaded) {
            throw "Download failed. If GitHub is slow in your network, retry with `$env:GITHUB_PROXY='https://ghfast.top/' or clone the repo manually and run .\install.ps1."
        }

        $Found = Get-ChildItem -Path $TempDir -Directory | ForEach-Object {
            Join-Path $_.FullName ".agents\skills\$SkillName"
        } | Where-Object { Test-Path (Join-Path $_ 'SKILL.md') } | Select-Object -First 1
        if (-not $Found) {
            throw "Failed to locate .agents/skills/$SkillName inside downloaded package."
        }
        $SourceDir = $Found
    }

    $Targets = @(Join-Path $env:USERPROFILE '.agents\skills')
    if (Test-Path (Join-Path $env:USERPROFILE '.claude')) {
        $Targets += (Join-Path $env:USERPROFILE '.claude\skills')
    }

    foreach ($Base in $Targets) {
        New-Item -ItemType Directory -Force -Path $Base | Out-Null
        $LegacyDest = Join-Path $Base $LegacySkillName
        if (Test-Path $LegacyDest) {
            Remove-Item -Recurse -Force $LegacyDest
            Write-Host "[Migrated] Removed legacy '$LegacySkillName' -> upgraded to '$SkillName'"
        }
        $Dest = Join-Path $Base $SkillName
        if (Test-Path $Dest) {
            Remove-Item -Recurse -Force $Dest
        }
        Copy-Item -Recurse -Force $SourceDir $Dest
        Write-Host "[OK] Installed '$SkillName' -> $Dest"
    }

    Write-Host ""
    Write-Host "Done! EasyGame (formerly ai-minigame-publisher) is ready. Two easy ways to start:"
    Write-Host "  1) Visual Studio UI (recommended for beginners):"
    Write-Host "     node `"$env:USERPROFILE\.agents\skills\$SkillName\scripts\publish.mjs`" studio"
    Write-Host "  2) Or open your AI Agent and say:"
    Write-Host '     "Open EasyGame visual studio" / "Publish my mini-game"'
} finally {
    if ($TempDir -and (Test-Path $TempDir)) {
        Remove-Item -Recurse -Force $TempDir
    }
}
