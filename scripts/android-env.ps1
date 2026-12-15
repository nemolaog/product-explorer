param([string]$Tools = 'G:\Development\ExplorerTools')
$env:JAVA_HOME = Join-Path $Tools 'jdk-17.0.21.1+2'
$env:ANDROID_HOME = Join-Path $Tools 'AndroidSDK'
$env:ANDROID_USER_HOME = Join-Path $Tools 'android-user'
$env:ANDROID_EMULATOR_HOME = $env:ANDROID_USER_HOME
$env:ANDROID_AVD_HOME = Join-Path $env:ANDROID_USER_HOME 'avd'
$env:GRADLE_USER_HOME = Join-Path $Tools 'gradle-cache'
$bins = @(
  "$env:JAVA_HOME\bin"
  "$Tools\gradle-8.11.1\bin"
  "$env:ANDROID_HOME\platform-tools"
  "$env:ANDROID_HOME\emulator"
  "$env:ANDROID_HOME\cmdline-tools\latest\bin"
)
foreach ($bin in $bins) {
  if (!(Test-Path -LiteralPath $bin)) { throw "Missing tool directory $bin" }
}
$env:Path = ($bins -join ';') + ';' + $env:Path
