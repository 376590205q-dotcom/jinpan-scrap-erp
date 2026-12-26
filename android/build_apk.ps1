$ErrorActionPreference = "Stop"

# ==============================================================================
# 金算盘 · 贵金属废料收货管理系统 Pro (v3.0.0) — 一键可复现 Android APK 编译脚本
# 包名: com.jinpan.scraphub | versionCode: 300 | versionName: 3.0.0
# minSdk: 24 | targetSdk: 35
# ==============================================================================

$AndroidRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $AndroidRoot
$WebSrcDir   = Join-Path $ProjectRoot "web"
$PromoIntro  = Join-Path $ProjectRoot "promo\intro.html"

$AppMainDir  = Join-Path $AndroidRoot "app\src\main"
$AssetsDir   = Join-Path $AppMainDir "assets"
$ResDir      = Join-Path $AppMainDir "res"
$ManifestXml = Join-Path $AppMainDir "AndroidManifest.xml"
$JavaSrcDir  = Join-Path $AppMainDir "java"

$BuildDir    = Join-Path $AndroidRoot "build"
$DistDir     = Join-Path $AndroidRoot "dist"
$Keystore    = Join-Path $AndroidRoot "release.keystore"
$OutApk      = Join-Path $DistDir "金算盘贵金属收货_Pro_v3.0.apk"

# Toolchain paths
$JdkBin      = "D:\AndroidBuildTools\jdk-17.0.21.1+2\bin"
$BuildTools  = "D:\AndroidBuildTools\android-15"
$AndroidJar  = "D:\AndroidBuildTools\android-35\android.jar"
$PythonExe   = "C:\Users\ww\AppData\Local\Programs\Python\Python312\python.exe"

$JavacExe    = Join-Path $JdkBin "javac.exe"
$KeytoolExe  = Join-Path $JdkBin "keytool.exe"
$Aapt2Exe    = Join-Path $BuildTools "aapt2.exe"
$D8Bat       = Join-Path $BuildTools "d8.bat"
$ZipalignExe = Join-Path $BuildTools "zipalign.exe"
$ApkSignBat  = Join-Path $BuildTools "apksigner.bat"

# Ensure JAVA_HOME and PATH include JDK 17 for d8.bat & apksigner.bat
$env:JAVA_HOME = "D:\AndroidBuildTools\jdk-17.0.21.1+2"
$env:PATH      = "$JdkBin;$BuildTools;$env:PATH"

function Assert-Tool([string]$Path, [string]$Label) {
    if (-not (Test-Path $Path)) {
        throw "缺少必要构建工具 [$Label]: $Path"
    }
}

Write-Host "=== [1/8] 检查工具链与源码环境 ===" -ForegroundColor Cyan
Assert-Tool $JavacExe    "javac"
Assert-Tool $KeytoolExe  "keytool"
Assert-Tool $Aapt2Exe    "aapt2"
Assert-Tool $D8Bat       "d8"
Assert-Tool $ZipalignExe "zipalign"
Assert-Tool $ApkSignBat  "apksigner"
Assert-Tool $AndroidJar  "android.jar"
Assert-Tool $PythonExe   "python"

if (-not (Test-Path (Join-Path $WebSrcDir "index.html"))) {
    throw "未找到前端入口文件: $(Join-Path $WebSrcDir 'index.html')，请确认 web/ 已构建完成。"
}

# Generate icons if missing
$SampleIcon = Join-Path $ResDir "mipmap-xxxhdpi\ic_launcher.png"
if (-not (Test-Path $SampleIcon)) {
    Write-Host "正在生成应用图标..." -ForegroundColor Yellow
    & $PythonExe (Join-Path $AndroidRoot "scripts\generate_icons.py")
    if ($LASTEXITCODE -ne 0) { throw "图标生成失败" }
}

Write-Host "=== [2/8] 同步前端静态资源至 app/src/main/assets/ ===" -ForegroundColor Cyan
$ApkPackPy = Join-Path $AndroidRoot "scripts\apk_pack.py"
& $PythonExe $ApkPackPy sync $WebSrcDir $AssetsDir $PromoIntro
if ($LASTEXITCODE -ne 0) { throw "前端资源同步失败" }

Write-Host "=== [3/8] 清理并准备构建目录 ===" -ForegroundColor Cyan
if (Test-Path $BuildDir) {
    Remove-Item -Path $BuildDir -Recurse -Force
}
$CompiledResDir = Join-Path $BuildDir "compiled_res"
$GenDir         = Join-Path $BuildDir "gen"
$ClassesDir     = Join-Path $BuildDir "classes"
$DexDir         = Join-Path $BuildDir "dex"
New-Item -ItemType Directory -Path $CompiledResDir, $GenDir, $ClassesDir, $DexDir, $DistDir -Force | Out-Null

Write-Host "=== [4/8] 使用 aapt2 编译并链接 Android 资源 ===" -ForegroundColor Cyan
$ResZip  = Join-Path $CompiledResDir "res.zip"
$BaseApk = Join-Path $BuildDir "base.apk"

& $Aapt2Exe compile --dir $ResDir -o $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile 失败" }

& $Aapt2Exe link `
    -I $AndroidJar `
    --manifest $ManifestXml `
    --java $GenDir `
    -o $BaseApk `
    --min-sdk-version 24 `
    --target-sdk-version 35 `
    --version-code 300 `
    --version-name "3.0.0" `
    -R $ResZip `
    --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw "aapt2 link 失败" }

Write-Host "=== [5/8] 使用 javac 编译 Java 源码 ===" -ForegroundColor Cyan
$JavaFiles = @()
$JavaFiles += Get-ChildItem -Path $GenDir -Recurse -Filter "*.java" | ForEach-Object { $_.FullName }
$JavaFiles += Get-ChildItem -Path $JavaSrcDir -Recurse -Filter "*.java" | ForEach-Object { $_.FullName }

& $JavacExe -encoding UTF-8 -source 11 -target 11 -classpath $AndroidJar -d $ClassesDir $JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac 编译失败" }

Write-Host "=== [6/8] 使用 d8 转换为 DEX 字节码 ===" -ForegroundColor Cyan
$ClassFiles = Get-ChildItem -Path $ClassesDir -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
& $D8Bat --min-api 24 --lib $AndroidJar --output $DexDir $ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 转换失败" }

Write-Host "=== [7/8] 打包 DEX 与前端 assets 并执行 zipalign 4字节对齐 ===" -ForegroundColor Cyan
$UnsignedApk = Join-Path $BuildDir "unsigned.apk"
$AlignedApk  = Join-Path $BuildDir "aligned.apk"
$ClassesDex  = Join-Path $DexDir "classes.dex"

& $PythonExe $ApkPackPy pack $BaseApk $UnsignedApk $ClassesDex $AssetsDir
if ($LASTEXITCODE -ne 0) { throw "APK 打包失败" }

& $ZipalignExe -f -p 4 $UnsignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign 对齐失败" }

Write-Host "=== [8/8] 签名 APK 并执行完整性验证 ===" -ForegroundColor Cyan
if (-not (Test-Path $Keystore)) {
    Write-Host "未检测到 release.keystore，正在自动生成发布签名密钥..." -ForegroundColor Yellow
    & $KeytoolExe -genkeypair `
        -keystore $Keystore `
        -storepass "jinpan2026" `
        -keypass "jinpan2026" `
        -alias "jinpan_release" `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -dname "CN=JinPan ScrapHub, OU=Mobile, O=JinPan Tech, L=Shenzhen, ST=Guangdong, C=CN"
    if ($LASTEXITCODE -ne 0) { throw "keytool 生成签名密钥失败" }
}

if (Test-Path $OutApk) {
    Remove-Item -Path $OutApk -Force
}

& $ApkSignBat sign `
    --ks $Keystore `
    --ks-key-alias "jinpan_release" `
    --ks-pass "pass:jinpan2026" `
    --key-pass "pass:jinpan2026" `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --out $OutApk `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner 签名失败" }

Write-Host "`n--- apksigner verify --verbose ---" -ForegroundColor Green
& $ApkSignBat verify --verbose $OutApk
if ($LASTEXITCODE -ne 0) { throw "apksigner 签名验证失败" }

$FileInfo = Get-Item $OutApk
$SizeMB = [Math]::Round($FileInfo.Length / 1MB, 2)
Write-Host "`nAPK 构建与签名验证成功！" -ForegroundColor Green
Write-Host "输出路径: $OutApk"
Write-Host "文件大小: $($FileInfo.Length) bytes ($SizeMB MB)"
