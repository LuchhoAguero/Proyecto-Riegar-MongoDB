# Ejecutar mientras F3.escribir() corre en la consola de Compass.
# Solo termina el primario propio del laboratorio y lo restaura en finally.
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
$runtime = Join-Path $projectRoot '.local\fase3'
$evidence = Join-Path $projectRoot 'evidencias\fase3\compass'
$mongodExe = (Get-Command mongod).Source
$utf8 = New-Object Text.UTF8Encoding($false)
$initial = Get-Content -Raw -LiteralPath (Join-Path $evidence 'estado-inicial.json') | ConvertFrom-Json
$primary = ($initial.miembros | Where-Object estado -eq 'PRIMARY').nodo
$secondary = ($initial.miembros | Where-Object estado -eq 'SECONDARY').nodo
$port = [int]$primary.Split(':')[-1]
$nodes = Get-Content -Raw -LiteralPath (Join-Path $runtime 'procesos.json') | ConvertFrom-Json
$node = $nodes | Where-Object port -eq $port
if (-not $node) { throw 'No se reconoce el primario en los procesos del laboratorio.' }
$owned = Get-CimInstance Win32_Process -Filter "ProcessId = $($node.pid)"
if (-not $owned -or $owned.ExecutablePath -ne $mongodExe -or
    -not $owned.CommandLine.Contains($node.config) -or
    -not $node.config.StartsWith($runtime + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'El proceso no coincide con el primario propio del laboratorio.'
}
$writer = Get-Content -Raw -LiteralPath (Join-Path $evidence 'escritor-inicio.json') | ConvertFrom-Json
if ([DateTimeOffset]::UtcNow - [DateTimeOffset]::Parse($writer.fecha) -gt [TimeSpan]::FromSeconds(25)) {
    throw 'El escritor no corresponde a una ejecucion recien iniciada.'
}
$deadline = (Get-Date).AddSeconds(10)
do {
    $events = Get-Content -Raw -LiteralPath (Join-Path $evidence 'escritor.json') | ConvertFrom-Json
    $confirmed = @($events | Where-Object { $_.run -eq $writer.run -and $_.estado -eq 'CONFIRMADO' })
    if ($confirmed.Count -ge 5) { break }
    Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)
if ($confirmed.Count -lt 5) { throw 'No hay cinco inserciones confirmadas previas a la caida.' }
$env:RIEGAR_PROJECT_ROOT = $projectRoot
$env:RIEGAR_EVIDENCE_MODE = 'compass'
# Barrera majority antes del corte; la consola sigue escribiendo con w:1.
& mongosh --nodb --quiet --file (Join-Path $projectRoot 'scripts\fase3\barrera.js') | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Fallo la barrera de replicacion.' }
$control = @{ run = $writer.run; primarioOriginal = $primary; nuevoPrimarioEsperado = $secondary
    pidDetenido = $node.pid; caida = [DateTime]::UtcNow.ToString('o'); reinicio = $null }
$killed = $false
try {
    Stop-Process -Id $node.pid -Force
    $killed = $true
    [IO.File]::WriteAllText((Join-Path $evidence 'control-caida.json'), (ConvertTo-Json -InputObject $control), $utf8)
    Write-Output "Primario $primary detenido. Observar el escritor en Compass; restauracion automatica en 35 segundos."
    for ($step = 0; $step -lt 35; $step++) { Start-Sleep -Seconds 1 }
} finally {
    if ($killed) {
        $control.reinicio = [DateTime]::UtcNow.ToString('o')
        $restarted = Start-Process -FilePath $mongodExe -ArgumentList @('--config', ('"' + $node.config + '"')) -WindowStyle Hidden -PassThru
        $nodes = @($nodes | Where-Object port -ne $port) + @(@{ port = $port; pid = $restarted.Id; config = $node.config })
        [IO.File]::WriteAllText((Join-Path $runtime 'procesos.json'), (ConvertTo-Json -InputObject $nodes -Depth 5), $utf8)
        [IO.File]::WriteAllText((Join-Path $evidence 'control-caida.json'), (ConvertTo-Json -InputObject $control), $utf8)
        Write-Output "Nodo $primary reiniciado. Datos y servicio 27017 conservados."
    }
}
