#Requires -Version 7.4
param([Parameter(Mandatory)][string]$FixtureRoot)
$ErrorActionPreference = 'Stop'
$FixtureRoot = [IO.Path]::GetFullPath($FixtureRoot)
if (!$FixtureRoot.StartsWith('V:\Development\rust-htmx-ui\tmp\', [StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $FixtureRoot)) {
    throw 'Use a new fixture directory under the owning V: tmp directory'
}
$packer = Join-Path $PSScriptRoot 'Pack-Assets.ps1'
$sourceAssets = Join-Path (Split-Path $PSScriptRoot -Parent) 'assets'
function New-Fixture([string]$Name) {
    $root = Join-Path $FixtureRoot $Name
    $assets = Join-Path $root 'assets'
    New-Item -ItemType Directory -Path $assets -Force | Out-Null
    Copy-Item -Path (Join-Path $sourceAssets '*') -Destination $assets
    return @{root=$root;assets=$assets;output=(Join-Path $root 'artifacts\build\package')}
}
function Pack($Fixture, [switch]$Verify) {
    & $packer -AssetDirectory $Fixture.assets -ProjectStorage $Fixture.root -OutputDirectory $Fixture.output -VerifyOnly:$Verify | Out-Null
}
function Assert-Rejected([scriptblock]$Action, [string]$Message) {
    try { & $Action } catch {
        if (!$_.Exception.Message.Contains($Message)) { throw }
        return
    }
    throw ('Expected rejection: ' + $Message)
}
$f = New-Fixture 'deterministic'
Pack $f
$first = (Get-FileHash -LiteralPath (Join-Path $f.output 'rust-htmx-ui-assets.zip') -Algorithm SHA256).Hash
$f.output = Join-Path $f.root 'artifacts\build\second'
Pack $f
if ((Get-FileHash -LiteralPath (Join-Path $f.output 'rust-htmx-ui-assets.zip') -Algorithm SHA256).Hash -ne $first) { throw 'Package is not deterministic' }
Assert-Rejected {Pack $f} 'never overwrite'
'PASS: deterministic ZIP and overwrite rejection'

$f = New-Fixture 'changed'
Add-Content -LiteralPath (Join-Path $f.assets 'ui-runtime.js') -Value '// changed'
Assert-Rejected {Pack $f} 'Asset checksum differs'
'PASS: changed compiled asset rejected'

$f = New-Fixture 'missing'
Remove-Item -LiteralPath (Join-Path $f.assets 'ui-runtime.js')
Assert-Rejected {Pack $f} 'missing or unexpected'
'PASS: missing input rejected'

$f = New-Fixture 'source'
'export const source = true;' | Set-Content -LiteralPath (Join-Path $f.assets 'source.js')
Assert-Rejected {Pack $f} 'missing or unexpected'
'PASS: unexpected source payload rejected'

foreach ($mode in @('extra', 'missing', 'duplicate', 'changed')) {
    $f = New-Fixture ('archive-' + $mode)
    Pack $f
    $zip = [IO.Compression.ZipFile]::Open((Join-Path $f.output 'rust-htmx-ui-assets.zip'), [IO.Compression.ZipArchiveMode]::Update)
    try {
        if ($mode -in @('missing', 'changed')) { $zip.GetEntry('ui-runtime.js').Delete() }
        if ($mode -in @('extra', 'duplicate', 'changed')) {
            if ($mode -eq 'duplicate') { $zip.GetEntry('ui-core.js').Delete() }
            $name = if ($mode -eq 'extra') {'template.html'} else {'ui-runtime.js'}
            $entry = $zip.CreateEntry($name)
            $stream = $entry.Open()
            try { $bytes=[Text.Encoding]::UTF8.GetBytes('unexpected bytes'); $stream.Write($bytes, 0, $bytes.Length) }
            finally { $stream.Dispose() }
        }
    } finally { $zip.Dispose() }
    $message = switch ($mode) {
        'extra' {'payload count'}
        'missing' {'payload count'}
        'duplicate' {'duplicate payload'}
        'changed' {'payload size'}
    }
    Assert-Rejected {Pack $f -Verify} $message
    'PASS: archive ' + $mode + ' rejected during read-back verification'
}
$f = New-Fixture 'checksum-file'
Pack $f
'changed checksum file' | Set-Content -LiteralPath (Join-Path $f.output 'SHA256SUMS')
Assert-Rejected {Pack $f -Verify} 'Package SHA256SUMS differs'
'PASS: checksum-file mismatch rejected'
'All compiled package checks passed.'