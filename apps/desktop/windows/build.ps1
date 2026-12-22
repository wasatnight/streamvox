param(
    [Parameter(Mandatory)] [string] $WorkDir,
    [Parameter(Mandatory)] [string] $OutputDir,
    [string] $InnoCompiler = "${env:ProgramFiles}\Inno Setup 7\ISCC.exe",
    [string] $ToolsDir,
    [switch] $Offline
)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$version = (Get-Content -Raw -LiteralPath (Join-Path $project 'package.json') | ConvertFrom-Json).version
if ($version -notmatch '^(?<base>\d+\.\d+\.\d+)-beta\.(?<build>\d+)(?:\.(?<patch>\d{1,2}))?$') { throw "Versión beta inválida: $version" }
$revision = [int]$Matches.build
if ($Matches.patch) { $revision = $revision * 100 + [int]$Matches.patch }
if ($revision -gt 65535) { throw "Revisión de Windows inválida: $revision" }
$fileVersion = "$($Matches.base).$revision"
if (-not $ToolsDir) { $ToolsDir = Join-Path $WorkDir 'tools' }
$cache = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ToolsDir)
$output = (New-Item -ItemType Directory -Force -Path $OutputDir).FullName
$staging = (New-Item -ItemType Directory -Path (Join-Path $WorkDir ([Guid]::NewGuid().ToString('N')))).FullName
$appFiles = (New-Item -ItemType Directory -Path (Join-Path $staging 'app')).FullName
$notices = (New-Item -ItemType Directory -Path (Join-Path $appFiles 'licenses')).FullName

function Get-Artifact($Url, $Name, $Sha256) {
    $archive = Join-Path $cache $Name
    if (-not (Test-Path -LiteralPath $archive)) {
        if ($Offline) { throw "Falta $Name en la caché de compilación: $cache" }
        New-Item -ItemType Directory -Force -Path $cache | Out-Null
        $partial = $archive + '.part'
        Invoke-WebRequest $Url -OutFile $partial
        Move-Item -LiteralPath $partial -Destination $archive
    }
    if ($Sha256 -and (Get-FileHash -LiteralPath $archive).Hash -ne $Sha256) {
        throw "El SHA-256 de $Name no coincide."
    }
    return $archive
}

function Assert-Exit([string] $Stage) {
    if ($LASTEXITCODE -ne 0) { throw "$Stage devolvió $LASTEXITCODE." }
}

$uvZip = Get-Artifact 'https://github.com/astral-sh/uv/releases/download/0.13.10/uv-x86_64-pc-windows-msvc.zip' 'uv.zip' '297B3881FE1ADFB922BECC2C1613202ABB41DC83EA5FF43D472AA087CA1F8683'
$webviewZip = Get-Artifact 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg' 'webview2.zip' '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'

Expand-Archive -LiteralPath $uvZip -DestinationPath (Join-Path $staging 'uv')
Expand-Archive -LiteralPath $webviewZip -DestinationPath (Join-Path $staging 'webview2')
Copy-Item -LiteralPath (Join-Path $staging 'uv/uv.exe') -Destination $appFiles
$sdk = Join-Path $staging 'webview2'
$sdkCore = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'
$sdkForms = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
Copy-Item -LiteralPath $sdkCore,$sdkForms,(Join-Path $sdk 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $appFiles
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $notices 'WebView2-LICENSE.txt')
foreach ($license in 'LICENSE-MIT','LICENSE-APACHE') {
    $uvLicense = Get-Artifact "https://raw.githubusercontent.com/astral-sh/uv/0.13.10/$license" "uv-$license"
    Copy-Item -LiteralPath $uvLicense -Destination $notices
}
Copy-Item -LiteralPath (Join-Path $project 'LICENSE'),(Join-Path $project 'THIRD_PARTY_NOTICES.md') -Destination $notices
Copy-Item -LiteralPath (Join-Path $project 'docs/licenses/web-notices.txt'),(Join-Path $project 'docs/licenses/GPL-3.0.txt') -Destination $notices

# Source availability documentation
Copy-Item -LiteralPath (Join-Path $project 'SOURCE_AVAILABILITY.md') -Destination $notices

# Additional distribution licenses and inventories
Copy-Item -LiteralPath (Join-Path $project 'LICENSE-APACHE'),(Join-Path $project 'LICENSE-GPL-3.0') -Destination $notices

foreach ($inventory in 'piper-voices.csv','python-runtime.csv') {
    Copy-Item -LiteralPath (Join-Path $project "docs/licenses/$inventory") -Destination $notices
}

Push-Location $project
try {
    npm.cmd run build
    Assert-Exit 'Compilación web'
    Copy-Item -LiteralPath 'dist' -Destination (Join-Path $appFiles 'web') -Recurse
    $service = New-Item -ItemType Directory -Path (Join-Path $appFiles 'service')
    Get-ChildItem -LiteralPath 'services/tts' -File | Where-Object { $_.Extension -in '.py','.json' } | Copy-Item -Destination $service.FullName
    Copy-Item -LiteralPath 'services/tts/obs_source' -Destination $service.FullName -Recurse
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'requirements.lock') -Destination $appFiles
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    $icon = (Resolve-Path 'apps/desktop/src-tauri/icons/icon.ico').Path
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /reference:System.Net.Http.dll "/reference:$sdkCore" "/reference:$sdkForms" "/win32icon:$icon" "/out:$appFiles\StreamVoxPreview.exe" (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $PSScriptRoot 'ProcessJob.cs') (Join-Path $PSScriptRoot 'LocalService.cs')
    Assert-Exit 'Compilación de StreamVoxPreview.exe'
    & $InnoCompiler "/DAppVersion=$version" "/DFileVersion=$fileVersion" "/DStagePath=$staging" "/DOutputPath=$output" (Join-Path $PSScriptRoot 'StreamVox.iss')
    Assert-Exit 'Creación del instalador'
} finally {
    Pop-Location
}
$installer = Get-Item -LiteralPath (Join-Path $output "StreamVox-VoicePreview-$version-Windows-x64-Setup.exe")
$digest = (Get-FileHash -LiteralPath $installer.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
"$digest  $($installer.Name)" | Set-Content -LiteralPath ($installer.FullName + '.sha256') -Encoding ascii
$installer
Write-Host "Staged application: $appFiles"
