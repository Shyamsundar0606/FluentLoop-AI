param([int]$Port = 3100, [switch]$Offline)
$ErrorActionPreference = 'Stop'
if ($Port -lt 1024 -or $Port -gt 65535) {throw 'Invalid port'}
$info = New-Object System.Diagnostics.ProcessStartInfo
$info.FileName = (Get-Command node.exe).Source
$info.Arguments = 'server.mjs'
$info.WorkingDirectory = $PSScriptRoot
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$info.EnvironmentVariables.Clear()
foreach ($var in 'SystemRoot','PATH','TEMP','TMP','USERPROFILE') {
  $info.EnvironmentVariables[$var] = [Environment]::GetEnvironmentVariable($var)
}
$info.EnvironmentVariables['PORT'] = [string]$Port
$keyFile = Join-Path $PSScriptRoot '..\.publication-private\personal-local\groq.key'
if (!$Offline -and (Test-Path -LiteralPath $keyFile)) {
  $info.EnvironmentVariables['GROQ_API_KEY'] = [IO.File]::ReadAllText($keyFile).Trim()
}
$child = [Diagnostics.Process]::Start($info)
Start-Sleep -Seconds 1
if ($child.HasExited) {throw 'Guest startup failed. Check the port and Node version.'}
Write-Output "Guest preview http://127.0.0.2:$Port/ (PID $($child.Id))"
