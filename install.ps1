# Installs Ease Studio into After Effects (Windows).
#   .\install.ps1          copy the panel into the CEP extensions folder
#   .\install.ps1 -Link    link instead (for development: edits show up after reopening the panel)
#   .\install.ps1 -Remove  uninstall
# If PowerShell blocks the script, run: powershell -ExecutionPolicy Bypass -File .\install.ps1
param([switch]$Link, [switch]$Remove)
$ErrorActionPreference = 'Stop'

$Src = $PSScriptRoot
$DestDir = Join-Path $env:APPDATA 'Adobe\CEP\extensions'
$Dest = Join-Path $DestDir 'com.easestudio.panel'

function Remove-Existing {
  if (Test-Path $Dest) {
    $item = Get-Item $Dest -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { $item.Delete() }
    else { Remove-Item $Dest -Recurse -Force }
  }
}

if ($Remove) {
  Remove-Existing
  Write-Host 'Removed Ease Studio. Your presets are kept in Documents\Ease Studio (or the library folder you chose).'
  exit 0
}

# Unsigned panels need CEP debug mode (one-time, per CEP version).
foreach ($v in 9..13) {
  $key = "HKCU:\Software\Adobe\CSXS.$v"
  if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
  Set-ItemProperty -Path $key -Name PlayerDebugMode -Value '1'
}

New-Item -ItemType Directory -Force -Path $DestDir | Out-Null
Remove-Existing
if ($Link) {
  # A directory junction needs no admin rights.
  New-Item -ItemType Junction -Path $Dest -Target $Src | Out-Null
  Write-Host "Linked $Src -> $Dest"
} else {
  $skip = @('test', 'scripts', 'dist', 'docs', '.git', '.github', 'install.sh', 'install.ps1', '.gitignore')
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  Get-ChildItem -Path $Src -Force | Where-Object { $skip -notcontains $_.Name } |
    ForEach-Object { Copy-Item $_.FullName -Destination $Dest -Recurse -Force }
  Write-Host "Copied to $Dest"
}
Write-Host 'Restart After Effects, then open Window > Extensions > Ease Studio.'
