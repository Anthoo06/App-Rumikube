# Installe l'application Windows en silence, l'ouvre et attend la réponse du moteur natif.
# Le texte de la fenêtre est lu par l'accessibilité de Windows, sur l'application livrée telle quelle.
param([Parameter(Mandatory)] [string] $Installer)
$ErrorActionPreference = 'Stop'

$check = (Get-Content "$PSScriptRoot/../../../packages/bridge/fixtures/self-test.txt" -Raw).Trim()
Start-Process $Installer -ArgumentList '/S' -Wait
$app = "$env:LOCALAPPDATA\Rumikube\rumikube-app.exe"
if (-not (Test-Path $app)) { throw "Application introuvable après l'installation : $app" }
$process = Start-Process $app -PassThru

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

function Read-Window {
  $byProcess = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
  $window = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', $byProcess)
  if (-not $window) { return '(pas de fenêtre)' }
  $all = $window.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)
  ($all | ForEach-Object { $_.Current.Name } | Where-Object { $_ }) -join "`n"
}

function Save-Screen {
  $area = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $image = [System.Drawing.Bitmap]::new($area.Width, $area.Height)
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $image.Save("$PWD/capture-windows.png")
}

try {
  foreach ($attempt in 1..30) {
    Start-Sleep 2
    if ($process.HasExited) { throw "L'application s'est fermée, code $($process.ExitCode)" }
    $text = Read-Window
    if ($text -match "(Moteur natif|Native engine) .*$check") {
      Save-Screen
      Write-Host "Le moteur natif répond : $($Matches[0])"
      exit 0
    }
  }
  Save-Screen
  Write-Host "Dernier texte lu :`n$text"
  Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | Select-Object -First 3 -ExpandProperty CommandLine | Write-Host
  throw 'Pas de réponse du moteur natif.'
} finally {
  if (-not $process.HasExited) { Stop-Process $process }
}
