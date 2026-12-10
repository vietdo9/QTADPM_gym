param(
    [string]$Sdk = $env:ANDROID_HOME,
    [string]$Jdk = $env:JAVA_HOME,
    [string]$BuildTools = '36.0.0'
)
$ErrorActionPreference = 'Stop'
if ($BuildTools -notmatch '^\d+\.\d+\.\d+$') { throw "Build-tools version must use numeric major.minor.patch form: $BuildTools" }
if (-not $Sdk) { $Sdk = 'E:\Android\Sdk' }
if (-not $Jdk) { $Jdk = 'E:\androistudio\jbr' }
$project = Split-Path $PSScriptRoot -Parent
$tools = Join-Path $Sdk "build-tools\$BuildTools"
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
$java = Join-Path $Jdk 'bin\java.exe'
$javac = Join-Path $Jdk 'bin\javac.exe'
$keytool = Join-Path $Jdk 'bin\keytool.exe'
$build = Join-Path $PSScriptRoot ('.build\' + [Guid]::NewGuid().ToString('N'))
$release = Join-Path $project 'release'
$key = Join-Path $PSScriptRoot '.build\debug.jks'

foreach ($webInput in @('index.html','main.mjs','workout.mjs','camera.mjs','squat.mjs','vendor\pose_landmarker_lite.task',
    'vendor\wasm\vision_wasm_internal.wasm')) {
    $path = Join-Path (Join-Path $project 'web') $webInput
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Required bundled web input not found: $path" }
}

foreach ($required in @($tools, $platform, $java, $javac, $keytool, (Join-Path $tools 'aapt2.exe'), (Join-Path $tools 'zipalign.exe'), (Join-Path $tools 'lib\d8.jar'), (Join-Path $tools 'lib\apksigner.jar'))) {
    if (-not (Test-Path -LiteralPath $required)) { throw "Android build prerequisite not found: $required" }
}

function Invoke-BuildTool([string]$File, [string[]]$Arguments) {
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$File exited with code $LASTEXITCODE" }
}

New-Item -ItemType Directory -Force -Path "$build\classes",$release | Out-Null
if (-not (Test-Path -LiteralPath $key)) {
    Invoke-BuildTool $keytool @('-genkeypair','-keystore',$key,'-storepass','android','-keypass','android',
        '-alias','androiddebugkey','-dname','CN=Android Debug,O=Nhip Tap v2,C=VN','-keyalg','RSA','-keysize','2048','-validity','10000')
}
Invoke-BuildTool "$tools\aapt2.exe" @('compile','--dir',"$PSScriptRoot\res",'-o',"$build\res.zip")
Invoke-BuildTool "$tools\aapt2.exe" @('link','-I',$platform,'--manifest',"$PSScriptRoot\AndroidManifest.xml",
    '-o',"$build\unsigned.apk","$build\res.zip")
Invoke-BuildTool $javac @('--release','8','-encoding','UTF-8','-classpath',$platform,'-d',"$build\classes","$PSScriptRoot\MainActivity.java")
$classes = @(Get-ChildItem -LiteralPath "$build\classes" -Recurse -Filter '*.class' | ForEach-Object FullName)
Invoke-BuildTool $java (@('-cp',"$tools\lib\d8.jar",'com.android.tools.r8.D8','--min-api','26',
    '--lib',$platform,'--output',$build) + $classes)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$web = Join-Path $project 'web'
$archive = [IO.Compression.ZipFile]::Open("$build\unsigned.apk",[IO.Compression.ZipArchiveMode]::Update)
try {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,"$build\classes.dex",'classes.dex') | Out-Null
    foreach ($file in Get-ChildItem -LiteralPath $web -Recurse -File) {
        $relative = $file.FullName.Substring($web.Length + 1).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,('assets/web/' + $relative)) | Out-Null
    }
} finally {
    $archive.Dispose()
}
# Normalize ZIP timestamps so the aligned and signed APK is stable for the same inputs and local key.
$archive = [IO.Compression.ZipFile]::Open("$build\unsigned.apk",[IO.Compression.ZipArchiveMode]::Update)
try {
    foreach ($entry in $archive.Entries) { $entry.LastWriteTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero) }
} finally {
    $archive.Dispose()
}
Invoke-BuildTool "$tools\zipalign.exe" @('-f','4',"$build\unsigned.apk","$build\aligned.apk")
$apk = Join-Path $release 'NhipTap-v2-Android.apk'
Invoke-BuildTool $java @('-jar',"$tools\lib\apksigner.jar",'sign','--ks',$key,'--ks-pass','pass:android',
    '--key-pass','pass:android','--out',$apk,"$build\aligned.apk")
Invoke-BuildTool $java @('-jar',"$tools\lib\apksigner.jar",'verify','--verbose',$apk)
Write-Output $apk
