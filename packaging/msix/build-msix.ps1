param(
    [Parameter(Mandatory = $false)]
    [string]$IdentityName = "AmjadAAYD.Voltgeist",

    [Parameter(Mandatory = $false)]
    [string]$Publisher = "CN=00000000-0000-0000-0000-000000000000",

    [Parameter(Mandatory = $false)]
    [string]$PublisherDisplayName = "Amjad AAYD",

    [Parameter(Mandatory = $false)]
    [string]$Version = "0.28.0.0",

    [Parameter(Mandatory = $false)]
    [switch]$SkipCargoBuild
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir "..\..")).Path
$workspaceExe = Join-Path $repoRoot "target\release\voltgeist.exe"
$tauriExe = Join-Path $repoRoot "src-tauri\target\release\voltgeist.exe"
$releaseExe = if (Test-Path $workspaceExe) { $workspaceExe } else { $tauriExe }
$manifestTemplate = Join-Path $scriptDir "AppxManifest.xml"
$assetsSrc = Join-Path $scriptDir "Assets"
$stageDir = Join-Path $scriptDir "stage"
$outDir = Join-Path $scriptDir "out"

if (-not $SkipCargoBuild -or -not (Test-Path $releaseExe)) {
    Write-Host "[1/4] Building Tauri release executable..." -ForegroundColor Cyan
    Push-Location $repoRoot
    try {
        $env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
        npm run tauri build
        if ($LASTEXITCODE -ne 0) {
            throw "Tauri release build failed with exit code $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
    $releaseExe = if (Test-Path $workspaceExe) { $workspaceExe } else { $tauriExe }
}

if (-not (Test-Path $releaseExe)) {
    throw "Release binary not found at $releaseExe"
}

Write-Host "[2/4] Locating Windows SDK MakeAppx.exe..." -ForegroundColor Cyan
$makeAppx = Get-ChildItem -Path "C:\Program Files (x86)\Windows Kits\10\bin" -Recurse -Filter "makeappx.exe" -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match "\\x64\\makeappx\.exe$" } |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName

if (-not $makeAppx) {
    throw "MakeAppx.exe not found. Install the Windows 10/11 SDK via Visual Studio Installer."
}
Write-Host "Using MakeAppx: $makeAppx" -ForegroundColor DarkGray

Write-Host "[3/4] Staging MSIX package directory..." -ForegroundColor Cyan
if (Test-Path $stageDir) {
    Remove-Item -Recurse -Force $stageDir
}
New-Item -ItemType Directory -Path (Join-Path $stageDir "Assets") -Force | Out-Null
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

Copy-Item -Path $releaseExe -Destination (Join-Path $stageDir "voltgeist.exe") -Force
Copy-Item -Path (Join-Path $assetsSrc "*.png") -Destination (Join-Path $stageDir "Assets") -Force

$manifestXml = Get-Content -Path $manifestTemplate -Raw -Encoding UTF8
$manifestXml = $manifestXml.Replace("{{PACKAGE_IDENTITY_NAME}}", $IdentityName)
$manifestXml = $manifestXml.Replace("{{PUBLISHER_CN}}", $Publisher)
$manifestXml = $manifestXml.Replace("{{PUBLISHER_DISPLAY_NAME}}", $PublisherDisplayName)
$manifestXml = $manifestXml.Replace("{{PACKAGE_VERSION}}", $Version)
Set-Content -Path (Join-Path $stageDir "AppxManifest.xml") -Value $manifestXml -Encoding UTF8

$msixPath = Join-Path $outDir "Voltgeist-$Version-x64-unsigned.msix"
if (Test-Path $msixPath) {
    Remove-Item -Force $msixPath
}

Write-Host "[4/4] Packing unsigned MSIX for Microsoft Partner Center..." -ForegroundColor Cyan
& $makeAppx pack /d $stageDir /p $msixPath /o
if ($LASTEXITCODE -ne 0) {
    throw "MakeAppx failed with exit code $LASTEXITCODE"
}

Write-Host ""
Write-Host "Unsigned MSIX ready for Microsoft Store Partner Center (Product 9P9NDLG0L0F6):" -ForegroundColor Green
Write-Host "  $msixPath" -ForegroundColor White
Write-Host ""
Write-Host "Reminder: Pass your exact Partner Center Product Identity values when generating your submission build:" -ForegroundColor Yellow
Write-Host "  .\packaging\msix\build-msix.ps1 -IdentityName '<Package/Identity/Name>' -Publisher '<Package/Identity/Publisher>' -PublisherDisplayName '<Package/Properties/PublisherDisplayName>' -Version '0.28.0.0' -SkipCargoBuild" -ForegroundColor DarkGray
