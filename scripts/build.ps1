param(
  [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($OutDir)) {
  $OutDir = Join-Path $Root "dist"
}

function Strip-JsCommentsSafely {
  param([string]$Source)
  $sb = [System.Text.StringBuilder]::new($Source.Length)
  $len = $Source.Length
  $i = 0
  $state = "code" # code | sq | dq | bt | line | block

  while ($i -lt $len) {
    $ch = $Source[$i]
    $next = if ($i + 1 -lt $len) { $Source[$i + 1] } else { [char]0 }

    if ($state -eq "code") {
      if ($ch -eq "'" ) {
        $null = $sb.Append($ch)
        $state = "sq"
        $i++
      } elseif ($ch -eq '"') {
        $null = $sb.Append($ch)
        $state = "dq"
        $i++
      } elseif ($ch -eq '`') {
        $null = $sb.Append($ch)
        $state = "bt"
        $i++
      } elseif ($ch -eq '/' -and $next -eq '/') {
        $state = "line"
        $i += 2
      } elseif ($ch -eq '/' -and $next -eq '*') {
        $state = "block"
        $i += 2
      } else {
        $null = $sb.Append($ch)
        $i++
      }
    } elseif ($state -eq "sq" -or $state -eq "dq" -or $state -eq "bt") {
      $null = $sb.Append($ch)
      if ($ch -eq '\' -and $i + 1 -lt $len) {
        $null = $sb.Append($next)
        $i += 2
      } else {
        if (($state -eq "sq" -and $ch -eq "'") -or
            ($state -eq "dq" -and $ch -eq '"') -or
            ($state -eq "bt" -and $ch -eq '`')) {
          $state = "code"
        }
        $i++
      }
    } elseif ($state -eq "line") {
      if ($ch -eq "`r" -or $ch -eq "`n") {
        $null = $sb.Append($ch)
        $state = "code"
      }
      $i++
    } elseif ($state -eq "block") {
      if ($ch -eq '*' -and $next -eq '/') {
        $state = "code"
        $i += 2
      } else {
        if ($ch -eq "`n") {
          $null = $sb.Append($ch)
        }
        $i++
      }
    }
  }

  $cleaned = $sb.ToString()
  $lines = $cleaned -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" }
  return ($lines -join "`n")
}

function Minify-Css {
  param([string]$Css)
  $noComments = [regex]::Replace($Css, '(?s)/\*.*?\*/', '')
  $lines = $noComments -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" }
  $joined = $lines -join " "
  $joined = [regex]::Replace($joined, '\s*([{}:;,])\s*', '$1')
  $joined = [regex]::Replace($joined, ';\}' , '}')
  return $joined.Trim()
}

$indexPath = Join-Path $Root "index.html"
$html = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)

$scriptMatches = [regex]::Matches($html, '<script\s+defer\s+src="([^"]+)"></script>')
if ($scriptMatches.Count -eq 0) {
  throw "No deferred script tags found in index.html."
}

$cssMatch = [regex]::Match($html, '<link\s+rel="stylesheet"\s+href="([^"]+)">')
if (-not $cssMatch.Success) {
  throw "Stylesheet link not found in index.html."
}

if (Test-Path -LiteralPath $OutDir) {
  Remove-Item -LiteralPath $OutDir -Recurse -Force
}
New-Item -ItemType Directory -Path $OutDir | Out-Null

$rawJsBytes = 0
$jsParts = @()
foreach ($m in $scriptMatches) {
  $rel = $m.Groups[1].Value -replace '^\./', '' -replace '/', [System.IO.Path]::DirectorySeparatorChar
  $full = Join-Path $Root $rel
  if (-not (Test-Path -LiteralPath $full)) {
    throw "Missing source script: $rel"
  }
  $content = [System.IO.File]::ReadAllText($full, [System.Text.Encoding]::UTF8)
  $rawJsBytes += [System.Text.Encoding]::UTF8.GetByteCount($content)
  $stripped = Strip-JsCommentsSafely -Source $content
  # Strip dev-only debug globals assignment lines in production bundle
  $stripped = [regex]::Replace($stripped, '(?m)^Nautilus\.(activeEngine|settingsStore|progressStore|menuController)\s*=.*$\r?\n?', '')
  $jsParts += $stripped
}

$bundleJs = ($jsParts -join "`n") + "`n"
$bundleJsPath = Join-Path $OutDir "app.bundle.min.js"
[System.IO.File]::WriteAllText($bundleJsPath, $bundleJs, [System.Text.UTF8Encoding]::new($false))
$minJsBytes = [System.Text.Encoding]::UTF8.GetByteCount($bundleJs)

$cssRel = $cssMatch.Groups[1].Value -replace '^\./', '' -replace '/', [System.IO.Path]::DirectorySeparatorChar
$cssFull = Join-Path $Root $cssRel
$cssRaw = [System.IO.File]::ReadAllText($cssFull, [System.Text.Encoding]::UTF8)
$rawCssBytes = [System.Text.Encoding]::UTF8.GetByteCount($cssRaw)
$minCss = Minify-Css -Css $cssRaw
$minCssPath = Join-Path $OutDir "styles.min.css"
[System.IO.File]::WriteAllText($minCssPath, $minCss, [System.Text.UTF8Encoding]::new($false))
$minCssBytes = [System.Text.Encoding]::UTF8.GetByteCount($minCss)

$prodHtml = [regex]::Replace($html, '<link\s+rel="stylesheet"\s+href="[^"]+">', '<link rel="stylesheet" href="./styles.min.css">')
$firstScript = $true
$prodHtml = [regex]::Replace($prodHtml, '(?m)^\s*<script\s+defer\s+src="[^"]+"></script>\r?\n?', {
  param($match)
  if ($script:firstScript) {
    $script:firstScript = $false
    return '  <script defer src="./app.bundle.min.js"></script>' + "`n"
  }
  return ''
})

$prodIndexPath = Join-Path $OutDir "index.html"
[System.IO.File]::WriteAllText($prodIndexPath, $prodHtml, [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText((Join-Path $OutDir ".nojekyll"), "", [System.Text.UTF8Encoding]::new($false))

$assetsDir = Join-Path $Root "assets"
if (Test-Path -LiteralPath $assetsDir) {
  Copy-Item -Path $assetsDir -Destination (Join-Path $OutDir "assets") -Recurse -Force
}

Write-Output ("BUILD_OK OUT=" + $OutDir)
Write-Output ("SCRIPTS_BUNDLED=" + $scriptMatches.Count)
Write-Output ("JS_RAW_BYTES=" + $rawJsBytes + " JS_MIN_BYTES=" + $minJsBytes)
Write-Output ("CSS_RAW_BYTES=" + $rawCssBytes + " CSS_MIN_BYTES=" + $minCssBytes)
