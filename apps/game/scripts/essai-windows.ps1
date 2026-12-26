# Installe l'application Windows en silence, l'ouvre, attend le moteur natif, puis joue un tour contre un bot.
# Le texte de la fenêtre est lu par l'accessibilité de Windows, sur l'application livrée telle quelle.
param([Parameter(Mandatory)] [string] $Installer)
$ErrorActionPreference = 'Stop'

$check = (Get-Content "$PSScriptRoot/../../../packages/bridge/fixtures/self-test.txt" -Raw).Trim()
Start-Process $Installer -ArgumentList '/S' -Wait
$app = "$env:LOCALAPPDATA\Rumikube\rumikube-app.exe"
if (-not (Test-Path $app)) { throw "Application introuvable après l'installation : $app" }
$process = Start-Process $app -PassThru

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

function Get-Elements {
  $byProcess = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
  $window = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', $byProcess)
  if (-not $window) { return }
  $window.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)
}

# Attend que $Found rende quelque chose à partir des éléments de la fenêtre.
function Wait-For([string] $What, [scriptblock] $Found) {
  foreach ($attempt in 1..45) {
    Start-Sleep 2
    if ($process.HasExited) { throw "L'application s'est fermée, code $($process.ExitCode)" }
    $elements = @(Get-Elements)
    # La page peut changer pendant la lecture : on recommence.
    try { $result = & $Found $elements } catch { continue }
    if ($result) { Write-Host "OK : $What"; return $result }
  }
  Write-Host "Dernier texte lu :`n$(($elements | ForEach-Object { $_.Current.Name } | Where-Object { $_ }) -join "`n")"
  throw "Pas trouvé : $What"
}

function Find-Button($Elements, [string] $Pattern) {
  $Elements | Where-Object { $_.Current.Name -match "^($Pattern)$" -and $_.Current.IsEnabled -and
    $_.GetSupportedPatterns().Id -contains [System.Windows.Automation.InvokePattern]::Pattern.Id } | Select-Object -First 1
}

function Invoke-Button($Element) {
  $Element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Measure-Tiles($Elements) {
  @($Elements | Where-Object { $_.Current.Name -match '^(\d+ (noir|rouge|bleu|orange)|(black|red|blue|orange) \d+|Joker)\b' }).Count
}

function Save-Screen {
  $area = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $image = [System.Drawing.Bitmap]::new($area.Width, $area.Height)
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $image.Save("$PWD/capture-windows.png")
}

try {
  Invoke-Button (Wait-For 'accueil : Réglages' { param($all) Find-Button $all 'R.glages|Settings' })
  Wait-For "le moteur natif répond, contrôle $check" { param($all) $all | Where-Object { $_.Current.Name -match "(Moteur natif|Native engine) .*$check" } } | Out-Null
  Invoke-Button (Wait-For 'réglages : Accueil' { param($all) Find-Button $all 'Accueil|Home' })
  Invoke-Button (Wait-For 'accueil : Jouer' { param($all) Find-Button $all 'Jouer|Play' })
  Invoke-Button (Wait-For 'réglages de la partie : Commencer' { param($all) Find-Button $all 'Commencer|Start' })
  $draw = Wait-For "c'est mon tour" { param($all) Find-Button $all 'Piocher|Draw' }
  $before = Measure-Tiles @(Get-Elements)
  Invoke-Button $draw
  Wait-For "tuile piochée, le bot a joué, c'est de nouveau mon tour" {
    param($all) (Find-Button $all 'Piocher|Draw') -and (Measure-Tiles $all) -gt $before
  } | Out-Null
  Write-Host "Tuiles à l'écran : $before, puis $(Measure-Tiles @(Get-Elements))"
} finally {
  Save-Screen
  if (-not $process.HasExited) { Stop-Process $process }
}
