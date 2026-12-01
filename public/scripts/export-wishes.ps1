<#
.SYNOPSIS
  CharacterGetter - Local Genshin Impact Wish History Exporter (UIGF v3.0 JSON)

.DESCRIPTION
  Reads the local Genshin Impact web cache on your PC, fetches your wish history
  directly from HoYoverse's official getGachaLog API (Character, Weapon, Standard,
  and Chronicled banners), saves a UIGF v3.0 JSON file to your Downloads folder,
  and copies the JSON to your clipboard for one-click import into CharacterGetter.

  Privacy: This script runs 100% locally on your PC. Your authkey is only sent
  to HoYoverse's official API endpoint and never leaves your device otherwise.
#>

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host ""
Write-Host "=== CharacterGetter Local Wish Exporter ===" -ForegroundColor Yellow

# 1. Locate Genshin Impact output_log.txt (Global or CN)
$logCandidates = @(
  (Join-Path $env:USERPROFILE "AppData\LocalLow\miHoYo\Genshin Impact\output_log.txt"),
  (Join-Path $env:USERPROFILE "AppData\LocalLow\miHoYo\$([char]0x539F)$([char]0x795E)\output_log.txt")
)

$logPath = $logCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $logPath) {
  Write-Host "Could not find Genshin Impact output_log.txt." -ForegroundColor Red
  Write-Host "Please launch Genshin Impact on PC, open Wish -> History, and try again." -ForegroundColor Gray
  return
}

$logContent = Get-Content -Path $logPath -Raw -ErrorAction SilentlyContinue
$dataDirMatch = [regex]::Match($logContent, "[A-Za-z]:/[^\r\n]+?/(?:GenshinImpact_Data|YuanShen_Data)")
if (-not $dataDirMatch.Success) {
  Write-Host "Could not detect Genshin Impact installation path from output_log.txt." -ForegroundColor Red
  return
}

$gameDataDir = $dataDirMatch.Value -replace "/", "\"
$webCachesRoot = Join-Path $gameDataDir "webCaches"
if (-not (Test-Path $webCachesRoot)) {
  Write-Host "Could not find webCaches folder at: $webCachesRoot" -ForegroundColor Red
  return
}

# Pick the newest cache version folder (or fallback to root webCaches)
$latestCacheDir = Get-ChildItem -Path $webCachesRoot -Directory |
  Sort-Object {
    try { [version]$_.Name } catch { [version]"0.0.0.0" }
  } -Descending |
  Select-Object -First 1

$cacheFile = if ($latestCacheDir) {
  Join-Path $latestCacheDir.FullName "Cache\Cache_Data\data_2"
} else {
  Join-Path $webCachesRoot "Cache\Cache_Data\data_2"
}

if (-not (Test-Path $cacheFile)) {
  Write-Host "Could not find web cache file: $cacheFile" -ForegroundColor Red
  Write-Host "Open the in-game Wish -> History page first so Genshin writes the cache." -ForegroundColor Gray
  return
}

# 2. Copy cache to temp file (avoids lock while game is open) and extract latest Wish URL
$tempCache = Join-Path $env:TEMP ("cg_wish_cache_" + [guid]::NewGuid().ToString("N") + ".tmp")
try {
  Copy-Item -Path $cacheFile -Destination $tempCache -Force
  $bytes = [System.IO.File]::ReadAllBytes($tempCache)
  $rawText = [System.Text.Encoding]::ASCII.GetString($bytes)
} finally {
  if (Test-Path $tempCache) { Remove-Item -Path $tempCache -Force -ErrorAction SilentlyContinue }
}

$urlMatches = [regex]::Matches($rawText, "https://[^\x00-\x20`"']+?getGachaLog\?[^\x00-\x20`"']+?authkey=[^\x00-\x20`"']+")
if ($urlMatches.Count -eq 0) {
  Write-Host "No Wish History URL found in cache." -ForegroundColor Red
  Write-Host "In Genshin Impact, open Wish -> History, wait for page 1 to load, then re-run this command." -ForegroundColor Gray
  return
}

$rawUrl = $urlMatches[$urlMatches.Count - 1].Value
$uri = [System.Uri]$rawUrl
$baseEndpoint = "$($uri.Scheme)://$($uri.Host)$($uri.AbsolutePath)"

# Parse query params (preserving authkey, authkey_ver, sign_type, lang, game_biz, region, etc.)
$queryMap = @{}
foreach ($pair in ($uri.Query.TrimStart("?") -split "&")) {
  if (-not $pair) { continue }
  $kv = $pair -split "=", 2
  $k = $kv[0]
  $v = if ($kv.Length -gt 1) { $kv[1] } else { "" }
  if ($k -notin @("gacha_type", "page", "size", "end_id")) {
    $queryMap[$k] = $v
  }
}

$baseQuery = ($queryMap.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join "&"

# 3. Fetch all 4 banners directly from HoYoverse API
$banners = @(
  @{ Type = "301"; Name = "Character Event" },
  @{ Type = "302"; Name = "Weapon Event" },
  @{ Type = "200"; Name = "Standard" },
  @{ Type = "500"; Name = "Chronicled Wish" }
)

$allRecords = New-Object System.Collections.Generic.List[object]
$detectedUid = ""
$detectedLang = "en-us"
$detectedRegion = ""

foreach ($banner in $banners) {
  $gachaType = $banner.Type
  $page = 1
  $endId = "0"
  $bannerCount = 0

  Write-Host "Fetching $($banner.Name) ($gachaType)..." -NoNewline -ForegroundColor Cyan

  while ($true) {
    $reqUrl = "$($baseEndpoint)?$($baseQuery)&gacha_type=$gachaType&page=$page&size=20&end_id=$endId"
    try {
      $resp = Invoke-RestMethod -Uri $reqUrl -Method Get -TimeoutSec 15
    } catch {
      Write-Host " Request failed: $($_.Exception.Message)" -ForegroundColor Red
      break
    }

    if ($resp.retcode -ne 0) {
      Write-Host " API error ($($resp.retcode)): $($resp.message)" -ForegroundColor Red
      if ($resp.retcode -eq -101) {
        Write-Host "Authkey expired. Re-open Wish -> History in-game and run this script again." -ForegroundColor Yellow
      }
      break
    }

    $list = $resp.data.list
    if (-not $list -or $list.Count -eq 0) {
      break
    }

    if (-not $detectedRegion -and $resp.data.region) { $detectedRegion = $resp.data.region }

    foreach ($item in $list) {
      if (-not $detectedUid -and $item.uid) { $detectedUid = [string]$item.uid }
      if ($item.lang) { $detectedLang = [string]$item.lang }

      $uigfType = if ($item.gacha_type -eq "400") { "301" } else { [string]$item.gacha_type }
      $allRecords.Add([ordered]@{
        id              = [string]$item.id
        gacha_type      = [string]$item.gacha_type
        uigf_gacha_type = $uigfType
        item_id         = [string]$item.item_id
        count           = [string]$item.count
        time            = [string]$item.time
        name            = [string]$item.name
        lang            = [string]$item.lang
        item_type       = [string]$item.item_type
        rank_type       = [string]$item.rank_type
      })
      $bannerCount++
    }

    $endId = [string]$list[$list.Count - 1].id
    $page++
    Start-Sleep -Milliseconds 350
  }

  Write-Host " $bannerCount pulls" -ForegroundColor Green
}

if ($allRecords.Count -eq 0) {
  Write-Host "No wish records were fetched. Make sure you opened Wish -> History recently." -ForegroundColor Yellow
  return
}

# 4. Build UIGF v3.0 JSON payload
$uigfPayload = [ordered]@{
  info = [ordered]@{
    uid              = $detectedUid
    lang             = $detectedLang
    export_timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    export_time      = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    export_app       = "CharacterGetter-PowerShell"
    export_app_version = "1.0.0"
    uigf_version     = "v3.0"
    region           = $detectedRegion
  }
  list = $allRecords
}

$jsonOutput = $uigfPayload | ConvertTo-Json -Depth 6 -Compress

$downloadsDir = Join-Path $env:USERPROFILE "Downloads"
$outDir = if (Test-Path $downloadsDir) { $downloadsDir } else { (Get-Location).Path }
$outFile = Join-Path $outDir ("genshin-wishes-uigf-" + (Get-Date -Format "yyyyMMdd-HHmm") + ".json")

[System.IO.File]::WriteAllText($outFile, $jsonOutput, (New-Object System.Text.UTF8Encoding($false)))

try {
  Set-Clipboard -Value $jsonOutput
  $copied = $true
} catch {
  $copied = $false
}

Write-Host ""
Write-Host "Success! Exported $($allRecords.Count) total wishes." -ForegroundColor Green
Write-Host "Saved file: $outFile" -ForegroundColor White
if ($copied) {
  Write-Host "JSON also copied to your clipboard!" -ForegroundColor Cyan
  Write-Host "Return to CharacterGetter -> Wish Log and click 'Paste Exported JSON' (or upload the file above)." -ForegroundColor Yellow
} else {
  Write-Host "Return to CharacterGetter -> Wish Log and click 'Import File' to upload the file above." -ForegroundColor Yellow
}
Write-Host ""
