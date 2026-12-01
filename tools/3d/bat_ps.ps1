# ShoGy-HR - ALL Star Citizen FPS weapons (with their default magazine) -> web 3D (.glb), made on your PC.
# Read-only for the game. Everything stays in this folder:
#   tools\   unp4k, cgf-converter, texconv, a private copy of Node.js (nothing is installed into Windows)
#   cache\   files taken out of Data.p4k (kept for the next run; delete it any time)
#   SC_3D_web.zip   the result -> send this to Claude
$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
function Say($t, $c = "Cyan") { Write-Host $t -ForegroundColor $c }
$here = if ($env:SC3D_HOME) { $env:SC3D_HOME.TrimEnd('\') } else { (Get-Location).Path }
$self = [IO.File]::ReadAllText($env:SC3D_SELF)
$tools = Join-Path $here "tools"; New-Item -ItemType Directory $tools -Force | Out-Null
$cache = Join-Path $here "cache"; New-Item -ItemType Directory $cache -Force | Out-Null
$web = Join-Path $here "SC_3D_web"
$log = Join-Path $here "SC_3D_log.txt"; Set-Content $log "ShoGy-HR SC 3D $(Get-Date -Format s)" -Encoding UTF8
function Log($t) { Add-Content -Path $log -Value $t -Encoding UTF8 }
$status = Join-Path $here "SC3D_STATUS.txt"   # Claude watches this file: RUNNING -> DONE / FAILED
function Status($t) { Set-Content $status "$t $(Get-Date -Format s)" -Encoding UTF8 }
Status "RUNNING"
function Finish($ok) {   # big banner for 30 s, then the window closes by itself (Claude watches SC3D_STATUS.txt)
  if ($ok) { Status "DONE"; $c = "Green"; $b = @(" ____   ___  _   _ _____ ", "|  _ \ / _ \| \ | | ____|", "| | | | | | |  \| |  _|  ", "| |_| | |_| | |\  | |___ ", "|____/ \___/|_| \_|_____|") }
  else { Status "FAILED"; $c = "Red"; $b = @(" _____ _    ___ _     _____ ____  ", "|  ___/ \  |_ _| |   | ____|  _ \ ", "| |_ / _ \  | || |   |  _| | | | |", "|  _/ ___ \ | || |___| |___| |_| |", "|_|/_/   \_\___|_____|_____|____/ ") }
  Write-Host ""; foreach ($l in $b) { Write-Host "    $l" -ForegroundColor $c }; Write-Host ""
  for ($i = 30; $i -gt 0; $i--) { Write-Host -NoNewline ("`r    Closing in {0,2} s ...  " -f $i) -ForegroundColor $c; Start-Sleep 1 }
  exit ([int](-not $ok))
}
trap { Log "FATAL: $_"; Say "Error: $_" Red; Finish $false }
$t0 = Get-Date
Say "=== ShoGy-HR: Star Citizen weapons -> 3D for the web ===" Green

# ---- 1) game
$P4k = $null
$cands = @()
foreach ($d in (Get-PSDrive -PSProvider FileSystem).Root) {
  $cands += "$d" + "Program Files\Roberts Space Industries\StarCitizen\LIVE\Data.p4k"
  $cands += "$d" + "Roberts Space Industries\StarCitizen\LIVE\Data.p4k"
  $cands += "$d" + "StarCitizen\LIVE\Data.p4k"
  foreach ($sub in (Get-ChildItem $d -Directory -ErrorAction SilentlyContinue)) { $cands += Join-Path $sub.FullName "Roberts Space Industries\StarCitizen\LIVE\Data.p4k" }
}
$P4k = $cands | Select-Object -Unique | Where-Object { Test-Path $_ } | Sort-Object { (Get-Item $_).LastWriteTime } -Descending | Select-Object -First 1
if (-not $P4k) { $P4k = Read-Host "Data.p4k not found. Paste the full path to ...\StarCitizen\LIVE\Data.p4k" }
Say "Game: $P4k"

# ---- 2) tools (downloaded once from their official pages into 'tools')
function FindTool($name) {
  foreach ($r in @($tools, $here, "$env:USERPROFILE\Downloads")) {
    if ($r -and (Test-Path $r)) { $f = Get-ChildItem $r -Recurse -Filter $name -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\cache\\' } | Select-Object -First 1; if ($f) { return $f.FullName } }
  }
  return $null
}
function GetTool($name, $repo, $pattern) {
  $t = FindTool $name; if ($t) { return $t }
  try {
    $r = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'ShoGy-HR' }
    $url = ($r.assets | Where-Object { $_.name -match $pattern } | Select-Object -First 1).browser_download_url
    if (-not $url) { throw "no release file" }
    Say "Downloading $name from github.com/$repo ..." Yellow
    $dst = Join-Path $tools (Split-Path $url -Leaf)
    Invoke-WebRequest $url -OutFile $dst -UseBasicParsing -Headers @{ 'User-Agent' = 'ShoGy-HR' }
    if ($dst -like '*.zip') { Expand-Archive $dst -DestinationPath (Join-Path $tools ($name -replace '\.exe$', '')) -Force; Remove-Item $dst }
  } catch { Say "Could not download $name ($($_.Exception.Message))" Red }
  return FindTool $name
}
$unp4k = GetTool "unp4k.exe" "dolkensp/unp4k" '\.zip$'
$cgf = GetTool "cgf-converter.exe" "Markemp/Cryengine-Converter" '^cgf-converter\.exe$'
$tex = GetTool "texconv.exe" "microsoft/DirectXTex" '^texconv\.exe$'
# private Node.js (official zip from nodejs.org, LTS 22) - only inside tools\node
$nodeDir = Join-Path $tools "node"
if (-not (Test-Path "$nodeDir\node.exe")) {
  try {
    Say "Downloading Node.js (private copy, ~30 MB) ..." Yellow
    $sums = (Invoke-WebRequest "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt" -UseBasicParsing).Content
    $zipName = [regex]::Match($sums, 'node-v22\.[0-9.]+-win-x64\.zip').Value
    $dst = Join-Path $tools $zipName
    Invoke-WebRequest "https://nodejs.org/dist/latest-v22.x/$zipName" -OutFile $dst -UseBasicParsing
    $want = ([regex]::Match($sums, '([0-9a-f]{64})\s+' + [regex]::Escape($zipName))).Groups[1].Value
    if ((Get-FileHash $dst -Algorithm SHA256).Hash.ToLower() -ne $want) { throw "checksum does not match" }
    Expand-Archive $dst -DestinationPath (Join-Path $tools "node_tmp") -Force; Remove-Item $dst
    Move-Item (Get-ChildItem (Join-Path $tools "node_tmp") -Directory | Select-Object -First 1).FullName $nodeDir
    Remove-Item (Join-Path $tools "node_tmp") -Recurse -Force -ErrorAction SilentlyContinue
  } catch { Say "Could not get Node.js ($($_.Exception.Message))" Red }
}
$node = "$nodeDir\node.exe"
$miss = @(); foreach ($p in @(@('unp4k.exe', $unp4k), @('cgf-converter.exe', $cgf), @('texconv.exe', $tex), @('node.exe', $(if (Test-Path $node) { $node })))) { if (-not $p[1]) { $miss += $p[0] } }
if ($miss.Count) { Say ("Missing: " + ($miss -join ", ") + ". Check the internet connection and run again.") Red; Finish $false }
$env:Path = "$nodeDir;$env:Path"

# the converter script + list of weapons travel inside this .bat file
$sc3d = Join-Path $tools "sc3d"; New-Item -ItemType Directory $sc3d -Force | Out-Null
function Block($name) { $m = [regex]::Match($self, "<#__$($name)__\r?\n([\s\S]*?)\r?\n__END_$($name)__#>"); return $m.Groups[1].Value }
[IO.File]::WriteAllText((Join-Path $sc3d "sc3d.mjs"), (Block "SC3D"), (New-Object Text.UTF8Encoding $false))
[IO.File]::WriteAllText((Join-Path $sc3d "manifest.json"), (Block "MANIFEST"), (New-Object Text.UTF8Encoding $false))
[IO.File]::WriteAllText((Join-Path $sc3d "package.json"), '{"name":"sc3d","private":true,"type":"module","dependencies":{"@gltf-transform/core":"4.5.1","@gltf-transform/functions":"4.5.1","@gltf-transform/extensions":"4.5.1","meshoptimizer":"1.3.0","sharp":"0.35.6"}}', (New-Object Text.UTF8Encoding $false))
if (-not (Test-Path "$sc3d\node_modules\sharp")) {
  Say "Installing the 3D libraries (once) ..." Yellow
  Push-Location $sc3d; & "$nodeDir\npm.cmd" install --no-audit --no-fund --loglevel=error 2>&1 | ForEach-Object { Log "$_" }; Pop-Location
  if (-not (Test-Path "$sc3d\node_modules\sharp")) { Say "Installing the libraries failed - see SC_3D_log.txt" Red; Finish $false }
}

# ---- 3) take the needed folders out of Data.p4k (once per game patch; new folders are added to the cache)
$stampF = Join-Path $cache "stamp.txt"; $gi = Get-Item $P4k; $stamp = "$($gi.Length) $($gi.LastWriteTimeUtc.Ticks)"
$data = Join-Path $cache "Data"; $doneF = Join-Path $cache "extracted.txt"
if (-not (Test-Path $stampF) -or (Get-Content $stampF -Raw).Trim() -ne $stamp) {
  if (Test-Path $data) { Remove-Item $data -Recurse -Force }
  if (Test-Path "$cache\gltf") { Remove-Item "$cache\gltf" -Recurse -Force }
  if (Test-Path $doneF) { Remove-Item $doneF -Force }
  Set-Content $stampF $stamp
}
$done = @{}; if (Test-Path $doneF) { Get-Content $doneF | ForEach-Object { $done[$_] = 1 } }
$filters = @("objects/fps_weapons/", "materials/layers/") + @((Get-Content "$sc3d\manifest.json" -Raw | ConvertFrom-Json).extract)
$todo = @($filters | Where-Object { $_ -and -not $done[$_] })
if ($todo.Count) {
  Push-Location $cache; $n = 0
  foreach ($f in $todo) {
    $n++; Say ("Extracting {0}/{1}: {2} (the first time this takes a while) ..." -f $n, $todo.Count, $f)
    & $unp4k $P4k $f 2>&1 | ForEach-Object { Log "$_" }
    Add-Content $doneF $f
  }
  Pop-Location
  if (-not (Test-Path $data)) { Say "Nothing was extracted - send Claude the file SC_3D_log.txt" Red; Finish $false }
} else { Say "Game files already extracted for this patch (cache)." DarkGray }
$dataSize = (Get-ChildItem $data -Recurse -File | Measure-Object Length -Sum).Sum / 1GB
Say ("Extracted: {0:N1} GB in 'cache'" -f $dataSize)

# ---- 4) what is needed
$needF = Join-Path $cache "needed.json"
& $node "$sc3d\sc3d.mjs" plan $data "$sc3d\manifest.json" $needF
$need = Get-Content $needF -Raw | ConvertFrom-Json

# ---- 5) textures: join split DDS (.dds + .dds.1..N), DDS -> PNG (max 1024 px)
function Join-Dds($base) {
  $hdr = [IO.File]::ReadAllBytes($base)
  if ([Text.Encoding]::ASCII.GetString($hdr, 0, 4) -ne 'DDS ') { return $null }
  $hl = [BitConverter]::ToUInt32($hdr, 4) + 4
  if ([Text.Encoding]::ASCII.GetString($hdr, 84, 4) -eq 'DX10') { $hl += 20 }
  $parts = Get-ChildItem -LiteralPath (Split-Path $base) -File | Where-Object { $_.FullName.StartsWith($base + '.', [StringComparison]::OrdinalIgnoreCase) -and $_.Name -match '\.dds\.(\d+)$' } |
    Sort-Object { [int]([regex]::Match($_.Name, '\.(\d+)$').Groups[1].Value) } -Descending
  $ms = New-Object IO.MemoryStream; $ms.Write($hdr, 0, $hl)
  foreach ($p in $parts) { $b = [IO.File]::ReadAllBytes($p.FullName); $ms.Write($b, 0, $b.Length) }
  $ms.Write($hdr, $hl, $hdr.Length - $hl)
  $outp = $base -replace '\.dds$', '.full.dds'; [IO.File]::WriteAllBytes($outp, $ms.ToArray()); return $outp
}
Add-Type -AssemblyName System.Drawing
function Shrink($png, $max) {
  try {
    $im = [Drawing.Image]::FromFile($png)
    if ($im.Width -le $max -and $im.Height -le $max) { $im.Dispose(); return }
    $k = $max / [Math]::Max($im.Width, $im.Height); $w = [int]($im.Width * $k); $h = [int]($im.Height * $k)
    $bm = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($bm)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($im, 0, 0, $w, $h); $g.Dispose(); $im.Dispose()
    $bm.Save($png + '.tmp', [Drawing.Imaging.ImageFormat]::Png); $bm.Dispose(); Move-Item ($png + '.tmp') $png -Force
  } catch { Log "shrink failed $png $_" }
}
$files = @{}; Get-ChildItem $data -Recurse -Filter *.dds -File | ForEach-Object { $files[$_.FullName.Substring($data.Length + 1).Replace('\', '/').ToLower()] = $_.FullName }
# textures that live in other folders (shared ship textures etc.): take those folders out too, once
$tdirs = @($need.textures | Where-Object { -not $files[$_] -and $_ -notmatch '^\$' } | ForEach-Object { ($_ -replace '/[^/]+$', '') + '/' } | Sort-Object -Unique | Where-Object { -not $done[$_] } | Select-Object -First 60)
if ($tdirs.Count) {
  Push-Location $cache; $n = 0
  foreach ($f in $tdirs) { $n++; Say ("Extracting textures {0}/{1}: {2}" -f $n, $tdirs.Count, $f) DarkGray; & $unp4k $P4k $f 2>&1 | ForEach-Object { Log "$_" }; Add-Content $doneF $f }
  Pop-Location
  $files = @{}; Get-ChildItem $data -Recurse -Filter *.dds -File | ForEach-Object { $files[$_.FullName.Substring($data.Length + 1).Replace('\', '/').ToLower()] = $_.FullName }
}
$n = 0; $made = 0; $tt = @($need.textures)
foreach ($rel in $tt) {
  $n++; if ($n % 25 -eq 0) { Say ("  textures {0}/{1}" -f $n, $tt.Count) DarkGray }
  $f = $files[$rel]; if (-not $f) { Log "texture not found: $rel"; continue }
  $png = $f -replace '\.dds$', '.png'; if (Test-Path $png) { continue }
  try { $full = Join-Dds $f } catch { Log "join failed $f $_"; continue }
  if (-not $full) { continue }
  & $tex -nologo -y -ft png -f R8G8B8A8_UNORM -m 1 -o (Split-Path $full) $full 2>&1 | ForEach-Object { Log "$_" }
  $out = $full -replace '\.dds$', '.png'
  if (Test-Path $out) { Move-Item $out $png -Force; Shrink $png 1024; $made++ }
  Remove-Item $full -Force -ErrorAction SilentlyContinue
}
Say ("Textures ready ({0} new)" -f $made) Green

# ---- 6) models -> glTF (cgf-converter), skipped when already done
$gl = Join-Path $cache "gltf"; New-Item -ItemType Directory $gl -Force | Out-Null
$have = @{}; Get-ChildItem $gl -Recurse -Filter *.gltf -File | ForEach-Object { $have[$_.BaseName.ToLower()] = 1 }
$n = 0; $mm = @($need.models)
foreach ($m in $mm) {
  $n++; $bn = [IO.Path]::GetFileNameWithoutExtension($m).ToLower(); if ($have[$bn]) { continue }
  Say ("  model {0}/{1}  {2}" -f $n, $mm.Count, (Split-Path $m -Leaf)) DarkGray
  & $cgf $m -objectdir $data -gltf -pp -out $gl 2>&1 | ForEach-Object { Log "$_" }
  if (-not (Get-ChildItem $gl -Recurse -Filter "$bn.gltf" -File -ErrorAction SilentlyContinue)) {   # some Greycat tools fail on their textures: retry without
    Log "retry with plain materials: $m"
    & $node "$sc3d\sc3d.mjs" notex $data $m
    & $cgf $m -objectdir $data -gltf -pp -notex -out $gl 2>&1 | ForEach-Object { Log "$_" }
    & $node "$sc3d\sc3d.mjs" restore $data $m
  }
}

# ---- 7) build the web models
if (Test-Path $web) { Remove-Item $web -Recurse -Force }
Say "Building web models ..."
& $node "$sc3d\sc3d.mjs" build $data $gl "$sc3d\manifest.json" $web 2>&1 | Tee-Object -FilePath (Join-Path $cache "build.txt")
Get-Content (Join-Path $cache "build.txt") | ForEach-Object { Log "$_" }
$mins = [int]((Get-Date) - $t0).TotalMinutes
$zips = @()
foreach ($g in @("weapons", "components", "armor")) {
  $gd = Join-Path $web $g; if (-not (Test-Path $gd)) { continue }
  Copy-Item $log $gd -ErrorAction SilentlyContinue
  if ($g -eq "weapons" -and (Test-Path "$web\_debug")) { Copy-Item "$web\_debug" $gd -Recurse -Force }
  $zip = Join-Path $here ("SC_3D_" + $g + ".zip"); if (Test-Path $zip) { Remove-Item $zip -Force }
  Compress-Archive -Path "$gd\*" -DestinationPath $zip -CompressionLevel Optimal; $zips += $zip
  Say ("{0}  ({1:N0} MB)" -f $zip, ((Get-Item $zip).Length / 1MB)) Green
}
Say ("DONE in {0} min. Claude picks the results up by itself. The 'cache' folder makes the next run fast; you may delete it." -f $mins) Green
$zip = $zips | Select-Object -Last 1
Finish $true
