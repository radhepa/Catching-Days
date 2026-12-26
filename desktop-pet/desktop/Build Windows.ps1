# Run in a checkout with Rust and the Microsoft C++ build tools installed.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    foreach ($crate in 'desktop','native') {
        cargo build --locked --release --manifest-path "$crate\Cargo.toml"
        if ($LASTEXITCODE -ne 0) { throw "$crate build failed" }
    }
    Copy-Item -LiteralPath 'desktop\target\release\catching-days-toad.exe' -Destination 'Catching Days Toad.exe'
    Copy-Item -LiteralPath 'native\target\release\toad-native.exe' -Destination 'native\toad-3d.exe'
    foreach ($name in 'hasu','ame','sumi','tabi','hotaru','neri','oto','kuri','mame') {
        foreach ($path in "native\models\$name.mesh","native\models\$name.bgra","native\flat\$name.json") {
            if (!(Test-Path -LiteralPath $path)) { throw "Missing asset $path" }
        }
    }
} finally { Pop-Location }
