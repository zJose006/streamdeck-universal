# Lee y cambia el estado de Spotify y Discord sin traerlos al frente.
# Entrada, una orden por linea: "watch spotify,discord" | "<id> <app> <accion>"
# Salida, un JSON por linea: {"state":{...}} | {"id":"1","error":"..."}
# Solo ASCII: Windows PowerShell lee mal los acentos de un archivo sin BOM.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Runtime.WindowsRuntime

$AE = [Windows.Automation.AutomationElement]
$Invoke = [Windows.Automation.InvokePattern]::Pattern
$Toggle = [Windows.Automation.TogglePattern]::Pattern
$Range = [Windows.Automation.RangeValuePattern]::Pattern
$isType = { param($type) New-Object Windows.Automation.PropertyCondition ($AE::ControlTypeProperty), $type }
$Buttons = New-Object Windows.Automation.OrCondition (& $isType ([Windows.Automation.ControlType]::Button)), (& $isType ([Windows.Automation.ControlType]::CheckBox))

# WinRT desde PowerShell: hay que pasar sus operaciones a tareas de .NET.
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-Operation($operation, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if ($task.Wait(3000)) { $task.Result }
}
$Manager = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$Repeat = [Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime]
$media = Wait-Operation ($Manager::RequestAsync()) $Manager

function Get-Session { $media.GetSessions() | Where-Object { $_.SourceAppUserModelId -match 'spotify' } | Select-Object -First 1 }

$found = @{} # app -> botones localizados
$age = @{}
$Sliders = & $isType ([Windows.Automation.ControlType]::Slider)
function Find-Buttons($app) {
  $process = Get-Process $app -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if (!$process) { return @{} }
  $all = @($AE::FromHandle($process.MainWindowHandle).FindAll('Descendants', $Buttons))
  if ($app -eq 'discord') {
    # Micro y auriculares son los dos primeros de esta clase, en cualquier idioma.
    $audio = @($all | Where-Object { $_.Current.ClassName -match 'audioButton' -and $_.GetSupportedPatterns() -contains $Toggle })
    if ($audio.Count -lt 2) { return @{} }
    return @{ mic = $audio[0]; deaf = $audio[1] }
  }
  $result = @{}
  # Barra del reproductor: aleatorio, anterior, reproducir, siguiente y la casilla de repetir.
  for ($i = 4; $i -lt $all.Count; $i++) {
    if ($all[$i].Current.ControlType -eq [Windows.Automation.ControlType]::CheckBox -and $all[$i - 4].Current.Name -match 'aleatori|shuffle') {
      $result.shuffle = $all[$i - 4]
      for ($j = $i - 5; $j -ge [Math]::Max(0, $i - 9); $j--) {
        if ($all[$j].Current.Name -match '^(A.adir a|Add to) ') { $result.like = $all[$j]; break }
      }
      break
    }
  }
  $result.mute = $all | Where-Object { $_.Current.Name -match '^((No )?silenciar|(un)?mute)$' } | Select-Object -First 1
  # El volumen es la unica barra que va de 0 a 1, en cualquier idioma.
  $result.volume = $AE::FromHandle($process.MainWindowHandle).FindAll('Descendants', $Sliders) | Where-Object {
    $_.GetSupportedPatterns() -contains $Range -and $_.GetCurrentPattern($Range).Current.Maximum -eq 1
  } | Select-Object -First 1
  return $result
}
function Get-Buttons($app) {
  $age[$app]++
  $stale = !$found[$app] -or $found[$app].Count -eq 0 -or $age[$app] -gt 8
  if (!$stale) { try { foreach ($b in $found[$app].Values) { if ($b) { [void]$b.Current.Name } } } catch { $stale = $true } }
  if ($stale) { $found[$app] = Find-Buttons $app; $age[$app] = 0 }
  return $found[$app]
}

function Get-Spotify {
  $session = Get-Session
  if (!$session) { return @{ open = $false } }
  $info = $session.GetPlaybackInfo()
  $b = Get-Buttons 'spotify'
  # El boton dice lo que hara el siguiente toque: habilitar el aleatorio, habilitar el inteligente o deshabilitarlo.
  $shuffle = if (!$b.shuffle) { if ($info.IsShuffleActive) { 'on' } else { 'off' } }
    elseif ($b.shuffle.Current.Name -notmatch '^(Habilitar|Activar|Enable)') { 'smart' }
    elseif ($b.shuffle.Current.Name -match 'aleatorio inteligente|smart shuffle') { 'on' }
    else { 'off' }
  @{
    open = $true; playing = "$($info.PlaybackStatus)" -eq 'Playing'; shuffle = $shuffle; repeat = "$($info.AutoRepeatMode)"
    liked = $(if ($b.like) { $b.like.Current.Name -notmatch 'gustan|Liked' })
    muted = $(if ($b.mute) { $b.mute.Current.Name -match '^(No silenciar|Unmute)$' })
    volume = $(if ($b.volume) { [Math]::Round($b.volume.GetCurrentPattern($Range).Current.Value * 100) })
  }
}
function Get-Discord {
  $b = Get-Buttons 'discord'
  if (!$b.mic) { return @{ open = $false } }
  @{ open = $true; mic = "$($b.mic.GetCurrentPattern($Toggle).Current.ToggleState)" -ne 'On'; deaf = "$($b.deaf.GetCurrentPattern($Toggle).Current.ToggleState)" -eq 'On' }
}

function Invoke-Spotify($what) {
  $session = Get-Session
  if (!$session) { throw 'closed' }
  $b = Get-Buttons 'spotify'
  $info = $session.GetPlaybackInfo()
  $done = switch ($what) {
    'play' { Wait-Operation ($session.TryTogglePlayPauseAsync()) ([bool]) }
    'next' { Wait-Operation ($session.TrySkipNextAsync()) ([bool]) }
    'prev' { Wait-Operation ($session.TrySkipPreviousAsync()) ([bool]) }
    'repeat' {
      $next = switch ("$($info.AutoRepeatMode)") { 'None' { 'List' } 'List' { 'Track' } default { 'None' } }
      Wait-Operation ($session.TryChangeAutoRepeatModeAsync($Repeat::$next)) ([bool])
    }
    'shuffle' {
      # Sin ventana no hay boton: Windows solo sabe encender y apagar.
      if ($b.shuffle) {
        $before = $b.shuffle.Current.Name
        $b.shuffle.GetCurrentPattern($Invoke).Invoke()
        # Spotify ignora otro toque hasta que termina el cambio.
        for ($i = 0; $i -lt 30 -and $b.shuffle.Current.Name -eq $before; $i++) { Start-Sleep -Milliseconds 50 }
        Start-Sleep -Milliseconds 200
        $true
      }
      else { Wait-Operation ($session.TryChangeShuffleActiveAsync(!$info.IsShuffleActive)) ([bool]) }
    }
    'like' {
      if (!$b.like) { throw 'hidden' }
      if ($b.like.Current.Name -notmatch 'gustan|Liked') { throw 'liked' } # pulsarlo abriria un menu
      $b.like.GetCurrentPattern($Invoke).Invoke(); $true
    }
    'mute' { if (!$b.mute) { throw 'hidden' }; $b.mute.GetCurrentPattern($Invoke).Invoke(); $true }
    { $_ -in 'up', 'down' } {
      if (!$b.volume) { throw 'hidden' }
      $slider = $b.volume.GetCurrentPattern($Range)
      # Spotify redondea a decimas, asi que se sube y se baja de 10 en 10.
      # Con 0 y 1 sin decimales, PowerShell usaria la version de enteros y redondearia a 0.
      $step = if ($what -eq 'up') { 0.1 } else { -0.1 }
      $goal = [Math]::Min(1.0, [Math]::Max(0.0, [Math]::Round($slider.Current.Value + $step, 1)))
      # Spotify aplica cada orden al recibir la siguiente: se repite hasta que queda puesta.
      foreach ($try in 1..4) {
        $slider.SetValue($goal)
        Start-Sleep -Milliseconds 15
        if ([Math]::Abs($slider.Current.Value - $goal) -lt 0.01) { break }
      }
      $true
    }
  }
  if (!$done) { throw 'rejected' }
}
function Invoke-Discord($what) {
  $b = Get-Buttons 'discord'
  if (!$b[$what]) { throw 'hidden' }
  $b[$what].GetCurrentPattern($Toggle).Toggle()
}

function Send-Line($value) { [Console]::Out.WriteLine((ConvertTo-Json $value -Compress -Depth 4)); [Console]::Out.Flush() }

$watch = @()
$last = ''
function Send-State {
  $state = @{}
  foreach ($app in $watch) {
    try { $state[$app] = if ($app -eq 'spotify') { Get-Spotify } else { Get-Discord } }
    catch { $found.Remove($app); $state[$app] = @{ open = $false } }
  }
  $text = ConvertTo-Json $state -Compress -Depth 4
  if ($text -ne $script:last) { $script:last = $text; Send-Line @{ state = $state } }
}

# [Console]::In espera de verdad aunque se le pida ReadLineAsync: pararia la vigilancia.
$orders = New-Object IO.StreamReader ([Console]::OpenStandardInput())
$read = $orders.ReadLineAsync()
while ($true) {
  $wait = if ($watch.Count) { 700 } else { -1 }
  if ($read.Wait($wait)) {
    $line = $read.Result
    if ($null -eq $line) { exit } # la app se ha cerrado
    $read = $orders.ReadLineAsync()
    $words = $line.Trim() -split ' '
    if ($words[0] -eq 'watch') {
      $watch = @("$($words[1])" -split ',' | Where-Object { $_ -in 'spotify', 'discord' })
      $last = ''
    } else {
      $reply = @{ id = $words[0] }
      try {
        if ($words[1] -eq 'spotify') { Invoke-Spotify $words[2] } else { Invoke-Discord $words[2] }
      } catch {
        $reply.error = "$($_.Exception.Message)"
        $found.Remove($words[1])
      }
      Send-Line $reply
      Start-Sleep -Milliseconds 120 # lo que tarda la app en repintar su boton
    }
  }
  if ($watch.Count) { Send-State }
}
