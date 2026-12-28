param(
    [Parameter(Mandatory)][string]$DestinationDirectory,
    [string]$ProjectStorage = 'V:\Development\rust-htmx-ui'
)
$ErrorActionPreference = 'Stop'
$pinPath = Join-Path (Split-Path $PSScriptRoot -Parent) 'runtime\shared-assets.pin.json'
$pin = Get-Content -LiteralPath $pinPath -Raw | ConvertFrom-Json
if ($pin.commit -cnotmatch '^[a-f0-9]{40}$' -or $pin.packageLockSHA256 -cnotmatch '^[a-f0-9]{64}$') {
    throw 'Invalid shared frontend commit or lockfile pin'
}

$destination = [IO.Path]::GetFullPath($DestinationDirectory)
$scratch = [IO.Path]::GetFullPath((Join-Path $ProjectStorage 'tmp')) + '\'
if ($destination -notmatch '^[vV]:\\' -or !$destination.StartsWith($scratch, [StringComparison]::OrdinalIgnoreCase) -or
    (Test-Path -LiteralPath $destination)) {
    throw 'Use a new shared toolchain checkout under the owning V: temporary directory'
}

$repository = 'https://github.com/marcuoli/htmx-ui-assets.git'
& git.exe init --quiet $destination
if ($LASTEXITCODE) { throw 'Could not initialize the shared frontend checkout' }
& git.exe -C $destination fetch --no-tags --depth=1 $repository $pin.commit
if ($LASTEXITCODE) { throw 'Could not fetch the pinned shared frontend commit' }
& git.exe -C $destination -c core.autocrlf=false checkout --quiet --detach FETCH_HEAD
if ($LASTEXITCODE) { throw 'Could not check out the pinned shared frontend commit' }
$revision = & git.exe -C $destination rev-parse HEAD
if ($LASTEXITCODE -or $revision -cne $pin.commit) { throw 'Shared frontend checkout differs from the pin' }
$lock = Get-FileHash -LiteralPath (Join-Path $destination 'package-lock.json') -Algorithm SHA256
if ($lock.Hash.ToLowerInvariant() -cne $pin.packageLockSHA256) { throw 'Shared frontend lockfile differs from the pin' }
