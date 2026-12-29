<# Checks the runtime, the build, the Claude Desktop config and the latest log. #>
. "$PSScriptRoot\common.ps1"
$ErrorActionPreference = 'Continue'

Write-Step 'Runtime'
Test-Node | Out-Null; Test-Pnpm | Out-Null
Write-Ok "Windows: $([Environment]::OSVersion.VersionString), PowerShell $($PSVersionTable.PSVersion)"

Write-Step 'Adobe Fresco'
$fresco = Get-AppxPackage -Name Adobe.Fresco
if ($fresco) { Write-Ok "Fresco $($fresco.Version)" } else { Write-Fail 'Adobe Fresco is not installed' }
if (Get-Process -Name Fresco -ErrorAction SilentlyContinue) { Write-Ok 'Running' } else { Write-Warn2 'Not running' }
$reply = '{"id":1,"op":"status","args":{}}' | & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot 'fresco-scripts\bridge.ps1')
if ("$reply" -match '"ok":\s*true') { Write-Ok 'Windows helper answers' } else { Write-Fail "Windows helper failed: $reply" }

Write-Step 'Server'
$entry = Join-Path $ProjectRoot 'dist\index.js'
if (Test-Path $entry) { Write-Ok (& node $entry --version) } else { Write-Fail 'dist\index.js is missing - run: pnpm build' }

Write-Step 'Claude Desktop config'
$cfg = Join-Path $env:APPDATA 'Claude\claude_desktop_config.json'
if (Test-Path $cfg) {
  $server = (Get-Content $cfg -Raw | ConvertFrom-Json).mcpServers.'fresco'
  if ($server) { Write-Ok "fresco: $($server.args -join ' ')" } else { Write-Warn2 'No "fresco" server entry' }
} else { Write-Warn2 "$cfg not found" }

Write-Step 'Logs'
$latest = Get-ChildItem (Join-Path $ProjectRoot 'logs') -Filter '*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($latest) { Write-Ok $latest.FullName; Get-Content $latest.FullName -Tail 5 } else { Write-Warn2 'No logs yet' }
