# 潮线 tideline — 版本升级守卫(Stop hook 入口)
#
# 任务完结时由 ZCode 的 Stop 事件调用:比对 package.json 的版本号与
# docs/发布与签名.md 校验值表里最后一次打包的版本,只有版本升级了
# 才在后台拉起 package-release.ps1。守卫本身秒级返回,不阻塞会话;
# 打包在独立进程进行,日志与锁文件落在 release/(已 gitignore)。

$ErrorActionPreference = 'SilentlyContinue'

$root = Split-Path -Parent $PSScriptRoot

# 1. 当前版本(package.json);PKG_HOOK_FAKE_VERSION 仅用于测试守卫分支
$pkgJson = [System.IO.File]::ReadAllText((Join-Path $root 'package.json'), (New-Object System.Text.UTF8Encoding($false)))
$version = ($pkgJson | ConvertFrom-Json).version
if ($env:PKG_HOOK_FAKE_VERSION) { $version = $env:PKG_HOOK_FAKE_VERSION }

# 2. 最近一次打出 Windows 安装包的版本:只看校验值表里的 Windows 安装包行,取其中最高的版本号。
#    文档末尾还有一张 Linux 校验值表,按"最后一行"取会把 Linux 版本当成本机打包版本,导致反复重打。
$lastPackaged = $null
$docPath = Join-Path $root 'docs\发布与签名.md'
foreach ($line in [System.IO.File]::ReadAllLines($docPath)) {
    if ($line -match '^\| V(\d+\.\d+\.\d+)\s.*-win64-setup\.exe') {
        $packed = [version]$matches[1]
        if ($null -eq $lastPackaged -or $packed -gt $lastPackaged) { $lastPackaged = $packed }
    }
}
if ($null -ne $lastPackaged) { $lastPackaged = $lastPackaged.ToString() }

if ($env:PKG_HOOK_DRY -eq '1') {
    Write-Host "current=$version lastPackaged=$lastPackaged"
    if ($lastPackaged -eq $version) { Write-Host 'decision=skip' } else { Write-Host 'decision=package' }
    exit 0
}

# 3. 版本没升级:直接返回,不打包
if ($lastPackaged -eq $version) { exit 0 }

# 4. 防重入锁:一次打包要几分钟,期间反复触发的 Stop 不重复拉起
$releaseDir = Join-Path $root 'release'
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$lockPath = Join-Path $releaseDir '.packaging.lock'
if (Test-Path $lockPath) {
    $age = (Get-Date) - (Get-Item $lockPath).LastWriteTime
    if ($age.TotalMinutes -lt 30) { exit 0 }
}
Set-Content -Path $lockPath -Value $version -Encoding UTF8

# 5. 后台打包:独立进程跑 package-release.ps1,输出进 release/packaging-hook.log,
#    成败都会清锁;守卫立即返回,会话不等待
$scriptPath = Join-Path $PSScriptRoot 'package-release.ps1'
$logPath = Join-Path $releaseDir 'packaging-hook.log'
$inner = "try { & '$scriptPath' } finally { Remove-Item -Force '$lockPath' -ErrorAction SilentlyContinue; Add-Content -Path '$logPath' -Value ('== 完成 ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -Encoding UTF8 }"
Start-Process -WindowStyle Hidden -FilePath powershell -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
    "& { $inner } *> '$logPath'"
)

exit 0
