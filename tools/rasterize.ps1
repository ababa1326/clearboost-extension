param(
  [string]$ChromePath
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$svgPath = Join-Path $root "icons\icon.svg"
$outputDir = Join-Path $root "icons"

if (-not $ChromePath) {
  $candidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
  )
  $ChromePath = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}

if (-not $ChromePath -or -not (Test-Path $ChromePath)) {
  throw "Chrome or Edge was not found. Pass -ChromePath with a Chromium executable."
}

$sizes = 16, 32, 48, 128
$profile = Join-Path $env:TEMP "clearboost-raster-profile"

try {
  foreach ($size in $sizes) {
    $output = Join-Path $outputDir "icon$size.png"
    $uri = [System.Uri]::new($svgPath).AbsoluteUri
    & $ChromePath `
      --headless=new `
      --disable-gpu `
      --hide-scrollbars `
      --force-device-scale-factor=1 `
      --window-size="$size,$size" `
      --user-data-dir="$profile" `
      --screenshot="$output" `
      $uri | Out-Null

    if (-not (Test-Path $output)) {
      throw "Failed to create $output"
    }
  }
}
finally {
  if (Test-Path $profile) {
    Remove-Item -LiteralPath $profile -Recurse -Force
  }
}

Write-Host "Created icon16.png, icon32.png, icon48.png, and icon128.png."
