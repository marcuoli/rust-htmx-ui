#Requires -Version 7.4
param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$AssetDirectory = (Join-Path (Split-Path $PSScriptRoot -Parent) 'assets'),
    [string]$ProjectStorage = 'V:\Development\rust-htmx-ui',
    [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
$buildRoot = [IO.Path]::GetFullPath((Join-Path $ProjectStorage 'artifacts\build')) + '\'
$releaseRoot = [IO.Path]::GetFullPath((Join-Path $ProjectStorage 'artifacts\releases')) + '\'
if ($OutputDirectory -notmatch '^[vV]:\\' -or
    (!$OutputDirectory.StartsWith($buildRoot, [StringComparison]::OrdinalIgnoreCase) -and
     !$OutputDirectory.StartsWith($releaseRoot, [StringComparison]::OrdinalIgnoreCase))) {
    throw 'Asset packages must use the owning V: artifacts/build or artifacts/releases directory'
}
# This is the complete browser payload, not a directory or extension-based source sweep.
[string[]]$approved = @(
    'LICENSE.txt', 'echarts-d3.LICENSE.txt', 'echarts-format.js', 'echarts.LICENSE.txt',
    'echarts.NOTICE.txt', 'echarts.min.js', 'echarts.provenance.json',
    'frontend-LICENSES.txt', 'frontend-versions.json', 'frontend.css', 'frontend.provenance.json',
    'rust-ui.css', 'tslib.CopyrightNotice.txt', 'tslib.LICENSE.txt',
    'ui-core.js', 'ui-core-ws.js', 'ui-feedback.js', 'ui-htmx-charts.js', 'ui-runtime.js',
    'ui.css', 'zrender.LICENSE.txt'
)
[Array]::Sort($approved, [StringComparer]::Ordinal)
$actual = @(Get-ChildItem -LiteralPath $AssetDirectory -Force)
if ($actual.Count -ne $approved.Count -or @($actual | Where-Object {$_.PSIsContainer -or $approved -cnotcontains $_.Name}).Count) {
    throw 'Asset directory contains missing or unexpected payloads'
}
$provenancePath = Join-Path $AssetDirectory 'frontend.provenance.json'
$provenance = Get-Content -LiteralPath $provenancePath -Raw | ConvertFrom-Json
$expected = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
foreach ($property in $provenance.assets.PSObject.Properties) {
    if ($approved -cnotcontains $property.Name -or $property.Name -ceq 'frontend.provenance.json') {
        throw 'Provenance contains an unexpected asset'
    }
    $expected.Add($property.Name, [string]$property.Value)
}
$expected.Add('frontend.provenance.json', (Get-FileHash -LiteralPath $provenancePath -Algorithm SHA256).Hash.ToLowerInvariant())
if ($expected.Count -ne $approved.Count) { throw 'Provenance does not cover the complete approved payload' }
foreach ($name in $approved) {
    if ((Get-FileHash -LiteralPath (Join-Path $AssetDirectory $name) -Algorithm SHA256).Hash -ne $expected[$name]) {
        throw ('Asset checksum differs from provenance: ' + $name)
    }
}
$zipPath = Join-Path $OutputDirectory 'rust-htmx-ui-assets.zip'
$sumsPath = Join-Path $OutputDirectory 'SHA256SUMS'
if (!$VerifyOnly) {
    if ((Test-Path -LiteralPath $zipPath) -or (Test-Path -LiteralPath $sumsPath)) {
        throw 'Package output exists; never overwrite verified artifacts'
    }
    New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
    $stream = [IO.File]::Open($zipPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
        $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $true)
        try {
            foreach ($name in $approved) {
                $entry = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
                $entry.LastWriteTime = [DateTimeOffset]::new(1980, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
                $entry.ExternalAttributes = 0
                $input = [IO.File]::OpenRead((Join-Path $AssetDirectory $name))
                $destination = $entry.Open()
                try { $input.CopyTo($destination) } finally { $destination.Dispose(); $input.Dispose() }
            }
        } finally { $archive.Dispose() }
    } finally { $stream.Dispose() }
}
# Inspect the finished ZIP independently, including duplicate names, sizes and bytes.
$archive = [IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    if ($archive.Entries.Count -ne $approved.Count) { throw 'Archive payload count differs from the approved inventory' }
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($entry in $archive.Entries) {
        if (!$expected.ContainsKey($entry.FullName) -or !$seen.Add($entry.FullName)) {
            throw 'Archive contains an unexpected or duplicate payload'
        }
        if ($entry.Length -ne (Get-Item -LiteralPath (Join-Path $AssetDirectory $entry.FullName)).Length) {
            throw ('Archive payload size differs: ' + $entry.FullName)
        }
        $stream = $entry.Open()
        try { $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)).ToLowerInvariant() }
        finally { $stream.Dispose() }
        if ($hash -ne $expected[$entry.FullName]) { throw ('Archive checksum differs: ' + $entry.FullName) }
    }
} finally { $archive.Dispose() }
$zipHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($VerifyOnly) {
    if (!(Test-Path -LiteralPath $sumsPath -PathType Leaf) -or
        (Get-Content -LiteralPath $sumsPath -Raw).Trim() -cne ($zipHash + '  rust-htmx-ui-assets.zip')) {
        throw 'Package SHA256SUMS differs from the verified ZIP'
    }
} else {
    ($zipHash + '  rust-htmx-ui-assets.zip') | Set-Content -LiteralPath $sumsPath
}
Write-Output ('Verified ' + $approved.Count + ' compiled assets/notices/metadata; no source, maps or templates.')
Write-Output ('Local output directory: ' + $OutputDirectory)
Write-Output ('Package: ' + $zipPath)
Write-Output ('SHA256: ' + $zipHash)