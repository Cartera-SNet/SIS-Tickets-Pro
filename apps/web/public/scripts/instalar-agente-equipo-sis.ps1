# SIS Mesa de Ayuda — instala un agente local que expone nombre y serial en http://127.0.0.1:17345/equipo
# Ejecutar una vez: powershell -ExecutionPolicy Bypass -File .\instalar-agente-equipo-sis.ps1

$ErrorActionPreference = 'Stop'
$carpeta = Join-Path $env:LOCALAPPDATA 'SIS-Tickets'
$scriptAgente = Join-Path $carpeta 'agente-equipo-sis.ps1'
$inicio = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\SIS-Tickets-AgenteEquipo.cmd'

New-Item -ItemType Directory -Force -Path $carpeta | Out-Null

@'
$ErrorActionPreference = "SilentlyContinue"
$port = 17345
$prefix = "http://127.0.0.1:$port/"

function Get-EquipoInfo {
  $nombre = $env:COMPUTERNAME
  if (-not $nombre) {
    try { $nombre = [System.Net.Dns]::GetHostName() } catch { $nombre = "EQUIPO" }
  }
  $serial = $null
  try { $serial = (Get-CimInstance -ClassName Win32_BIOS).SerialNumber } catch {}
  if (-not $serial) {
    try {
      $linea = (wmic bios get serialnumber /value | Where-Object { $_ -match "SerialNumber=" })
      if ($linea) { $serial = ($linea -split "=", 2)[1].Trim() }
    } catch {}
  }
  if (-not $serial) { $serial = "DESCONOCIDO" }
  return @{ nombre = $nombre.Trim(); serial = $serial.Trim() }
}

try {
  $listener = [System.Net.HttpListener]::new()
  $listener.Prefixes.Add($prefix)
  $listener.Start()
} catch {
  Write-Host "No se pudo iniciar el agente en $prefix : $($_.Exception.Message)"
  exit 1
}

Write-Host "Agente SIS equipo escuchando en $prefix"
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  $res.Headers.Add("Access-Control-Allow-Origin", "*")
  $res.Headers.Add("Access-Control-Allow-Methods", "GET, OPTIONS")
  $res.Headers.Add("Access-Control-Allow-Headers", "*")
  $res.Headers.Add("Access-Control-Allow-Private-Network", "true")
  if ($req.HttpMethod -eq "OPTIONS") {
    $res.StatusCode = 204
    $res.Close()
    continue
  }
  if ($req.Url.AbsolutePath -eq "/equipo") {
    $info = Get-EquipoInfo
    $json = (@{ nombre = $info.nombre; serial = $info.serial; computerName = $info.nombre } | ConvertTo-Json -Compress)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $res.ContentType = "application/json; charset=utf-8"
    $res.StatusCode = 200
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  } else {
    $res.StatusCode = 404
  }
  $res.Close()
}
'@ | Set-Content -Path $scriptAgente -Encoding UTF8

@"
@echo off
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$scriptAgente"
"@ | Set-Content -Path $inicio -Encoding ASCII

Write-Host "Agente instalado en: $scriptAgente"
Write-Host "Se iniciará con Windows: $inicio"
Write-Host "Iniciando ahora..."
Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$scriptAgente`""
Write-Host "Listo. Prueba: http://127.0.0.1:17345/equipo"
