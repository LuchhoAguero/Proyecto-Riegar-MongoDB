param(
    [ValidateSet('Preparar', 'Iniciar', 'Estado', 'Failover', 'Transacciones', 'Seguridad', 'Informe', 'Todo', 'Detener')]
    [string]$Accion = 'Estado'
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = Join-Path $projectRoot '.local\fase3'
$evidence = Join-Path $projectRoot 'evidencias\fase3'
$mongodExe = (Get-Command mongod -ErrorAction Stop).Source
$mongoshExe = (Get-Command mongosh -ErrorAction Stop).Source
$env:RIEGAR_PROJECT_ROOT = $projectRoot
$utf8 = New-Object Text.UTF8Encoding($false)

function Write-Json($Path, $Value) {
    [IO.File]::WriteAllText($Path, (ConvertTo-Json -InputObject $Value -Depth 20), $utf8)
}
function Read-Nodes {
    $stateFile = Join-Path $runtime 'procesos.json'
    if (Test-Path -LiteralPath $stateFile) {
        $items = Get-Content -Raw -LiteralPath $stateFile | ConvertFrom-Json
        foreach ($item in $items) { Write-Output $item }
        return
    }
    return @()
}
function Save-Nodes($Nodes) { Write-Json (Join-Path $runtime 'procesos.json') @($Nodes) }
function Get-OwnedProcess($Node) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($Node.pid)" -ErrorAction SilentlyContinue
    if ($null -eq $processInfo) { return $null }
    # Nunca detener por nombre, puerto o un PID reutilizado por otro proceso.
    if ($processInfo.ExecutablePath -ne $mongodExe -or
        -not $processInfo.CommandLine.Contains($Node.config) -or
        -not $Node.config.StartsWith($runtime + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'El PID guardado no corresponde a un proceso propio del laboratorio.'
    }
    return $processInfo
}
function Start-Node([int]$Port) {
    $nodes = @(Read-Nodes)
    $existing = $nodes | Where-Object port -eq $Port
    if ($existing -and (Get-OwnedProcess $existing)) { return }
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
        throw "Puerto $Port ocupado. No se modificara el proceso que lo usa."
    }
    $config = Join-Path $runtime "nodo-$Port\mongod.conf"
    if (-not (Test-Path -LiteralPath $config)) { throw 'Primero ejecutar Preparar.' }
    $process = Start-Process -FilePath $mongodExe -ArgumentList @('--config', ('"' + $config + '"')) -WindowStyle Hidden -PassThru
    $nodes = @($nodes | Where-Object port -ne $Port) + @([pscustomobject]@{ port = $Port; pid = $process.Id; config = $config })
    Save-Nodes $nodes
    $deadline = (Get-Date).AddSeconds(30)
    do {
        Start-Sleep -Milliseconds 300
        if ($process.HasExited) { throw "El nodo $Port no arranco. Revisar .local/fase3/nodo-$Port/mongod.log." }
        $listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($listening) { return }
    } while ((Get-Date) -lt $deadline)
    throw "Timeout al iniciar $Port."
}
function Invoke-Lab([string]$Script, [string]$Log = '') {
    $file = Join-Path $PSScriptRoot ("fase3\" + $Script + '.js')
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = @(& $mongoshExe --nodb --quiet --file $file 2>&1 | ForEach-Object { "$_" })
        $exitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousPreference }
    if ($Log) { [IO.File]::WriteAllLines((Join-Path $evidence $Log), [string[]]$output, $utf8) }
    if ($exitCode -ne 0) { throw "Fallo $Script (codigo $exitCode): $($output -join [Environment]::NewLine)" }
    return $output
}
function Prepare-Lab {
    New-Item -ItemType Directory -Force -Path $runtime, $evidence | Out-Null
    # En Windows MongoDB no comprueba los permisos del keyFile. Se restringen aqui.
    $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    # icacls modifica la DACL sin intentar escribir una SACL, lo que requeriria
    # un privilegio administrativo innecesario en algunas versiones de PowerShell.
    & icacls.exe $runtime /inheritance:r /grant:r "*$($currentSid.Value):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron restringir los permisos de los secretos.' }
    $unexpected = (Get-Acl -LiteralPath $runtime).Access | Where-Object {
        $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin @($currentSid.Value, 'S-1-5-18')
    }
    if ($unexpected) { throw 'La carpeta privada tiene permisos adicionales que deben revisarse.' }
    $credentialFile = Join-Path $runtime 'credenciales.json'
    $keyFile = Join-Path $runtime 'replica.key'
    $hasCredentials = Test-Path -LiteralPath $credentialFile
    $hasKey = Test-Path -LiteralPath $keyFile
    if ($hasCredentials -ne $hasKey) { throw 'Estado privado incompleto: recuperar credenciales y keyFile juntos; no regenerar sobre datos existentes.' }
    if (-not $hasCredentials) {
        foreach ($existingPort in @(27117, 27118, 27119)) {
            if (Test-Path -LiteralPath (Join-Path $runtime "nodo-$existingPort\data\WiredTiger")) {
                throw 'Hay datos sin credenciales. No se generaran claves nuevas.'
            }
        }
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            $adminBytes = New-Object byte[] 36; $rng.GetBytes($adminBytes)
            $appBytes = New-Object byte[] 36; $rng.GetBytes($appBytes)
            $keyBytes = New-Object byte[] 512; $rng.GetBytes($keyBytes)
            Write-Json $credentialFile @{
                admin = @{ user = 'riegar_admin'; password = [Convert]::ToBase64String($adminBytes); authSource = 'admin' }
                app = @{ user = 'riegar_app'; password = [Convert]::ToBase64String($appBytes); authSource = 'riegar_db' }
            }
            [IO.File]::WriteAllText($keyFile, [Convert]::ToBase64String($keyBytes), $utf8)
        } finally { $rng.Dispose() }
    }
    $template = [IO.File]::ReadAllText((Join-Path $projectRoot 'infra\fase3\mongod.conf'))
    foreach ($port in @(27117, 27118, 27119)) {
        $nodeDir = Join-Path $runtime "nodo-$port"
        New-Item -ItemType Directory -Force -Path (Join-Path $nodeDir 'data') | Out-Null
        $config = $template.Replace('__DATA__', ((Join-Path $nodeDir 'data').Replace('\', '/'))).
            Replace('__LOG__', ((Join-Path $nodeDir 'mongod.log').Replace('\', '/'))).
            Replace('__KEY__', $keyFile.Replace('\', '/')).Replace('__PORT__', [string]$port)
        [IO.File]::WriteAllText((Join-Path $nodeDir 'mongod.conf'), $config, $utf8)
    }
    Write-Output 'Configuraciones seguras y secretos locales preparados. Instancia 27017 sin cambios.'
}
function Start-Lab {
    foreach ($port in @(27117, 27118, 27119)) { Start-Node $port }
    Invoke-Lab 'inicializar' 'inicializacion-consola.txt'
}
function Run-Failover {
    $before = (Invoke-Lab 'estado' | Select-Object -Last 1) | ConvertFrom-Json
    $oldPrimary = ($before.members | Where-Object state -eq 'PRIMARY').name
    $newPrimary = ($before.members | Where-Object state -eq 'SECONDARY').name
    $oldPort = [int]($oldPrimary.Split(':')[-1])
    $node = Read-Nodes | Where-Object port -eq $oldPort
    if (-not $node -or -not (Get-OwnedProcess $node)) { throw 'Primario fuera del control del laboratorio.' }
    $env:RIEGAR_RUN = [Guid]::NewGuid().ToString('N')
    $env:RIEGAR_SURVIVOR = $newPrimary.Split(':')[-1]
    $writerLog = Join-Path $evidence 'failover-escritor.jsonl'
    $writerError = Join-Path $runtime 'escritor-error.txt'
    $writerFile = Join-Path $PSScriptRoot 'fase3\escritor.js'
    $writer = Start-Process -FilePath $mongoshExe -ArgumentList @('--nodb', '--quiet', '--file', ('"' + $writerFile + '"')) -WindowStyle Hidden -PassThru -RedirectStandardOutput $writerLog -RedirectStandardError $writerError
    # Abrir el handle mientras vive evita ExitCode nulo en Windows PowerShell 5.1.
    $writerHandle = $writer.Handle
    $killed = $false
    try {
        $deadline = (Get-Date).AddSeconds(15)
        do {
            Start-Sleep -Milliseconds 500
            if ($writer.HasExited) { throw 'El escritor termino antes de iniciar el failover.' }
            $lines = @(Get-Content -LiteralPath $writerLog -ErrorAction SilentlyContinue)
            $ready = @($lines | Where-Object { $_ -match 'insert_confirmado' }).Count -ge 5
        } while (-not $ready -and (Get-Date) -lt $deadline)
        if (-not $ready) { throw 'No hay inserciones confirmadas antes de la caida.' }
        Invoke-Lab 'barrera' | Out-Null
        Get-OwnedProcess $node | Out-Null
        $killedAt = [DateTime]::UtcNow.ToString('o')
        Stop-Process -Id $node.pid -Force
        $killed = $true
        Write-Output "Primario $oldPrimary detenido deliberadamente. Escritor sigue activo."
        Invoke-Lab 'observar-eleccion' 'failover-eleccion-consola.jsonl'
        Start-Sleep -Seconds 5
        $restartedAt = [DateTime]::UtcNow.ToString('o')
        Write-Json (Join-Path $evidence 'failover-control.json') @{
            originalPrimary = $oldPrimary; newPrimary = $newPrimary
            killedAt = $killedAt; restartedAt = $restartedAt; killedPid = $node.pid
        }
    } finally {
        # Incluso si falla la prueba se restaura el unico nodo que se detuvo.
        if ($killed) { Start-Node $oldPort }
        while (-not $writer.HasExited) { Start-Sleep -Seconds 1; $writer.Refresh() }
        $writer.WaitForExit()
    }
    if ($writer.ExitCode -ne 0) { throw 'Fallo del escritor; revisar .local/fase3/escritor-error.txt.' }
    Invoke-Lab 'reconciliar' 'failover-reconciliacion-consola.txt'
    # Evidencia del voto: extractos reales de los logs del candidato y del arbitro.
    $votes = @()
    foreach ($port in @([int]$env:RIEGAR_SURVIVOR, 27119)) {
        foreach ($line in Get-Content -LiteralPath (Join-Path $runtime "nodo-$port\mongod.log")) {
            try { $event = $line | ConvertFrom-Json } catch { continue }
            if ($event.msg -match '(?i)elect|vot' -and [DateTimeOffset]::Parse($event.t.'$date') -ge [DateTimeOffset]::Parse($killedAt)) {
                $votes += [pscustomobject]@{ port = $port; time = $event.t.'$date'; id = $event.id; message = $event.msg; attributes = $event.attr }
            }
        }
    }
    Write-Json (Join-Path $evidence 'failover-votos.json') $votes
    if (-not ($votes | Where-Object { $_.port -eq 27119 -and $_.attributes.request -match 'dryRun: false' -and $_.attributes.response -match 'voteGranted: true' })) {
        throw 'Falta el registro de voto del arbitro.'
    }
}

switch ($Accion) {
    'Preparar' { Prepare-Lab }
    'Iniciar' { Start-Lab }
    'Estado' { Invoke-Lab 'estado' }
    'Failover' { Run-Failover }
    'Transacciones' { Invoke-Lab 'transacciones' 'transacciones-consola.jsonl' }
    'Seguridad' { Invoke-Lab 'seguridad' 'seguridad-consola.jsonl' }
    'Informe' { Invoke-Lab 'informe' }
    'Todo' {
        Prepare-Lab
        Start-Lab
        Run-Failover
        Invoke-Lab 'transacciones' 'transacciones-consola.jsonl'
        Invoke-Lab 'seguridad' 'seguridad-consola.jsonl'
        Invoke-Lab 'estado'
        Invoke-Lab 'informe'
    }
    'Detener' {
        foreach ($node in @(Read-Nodes)) {
            if (Get-OwnedProcess $node) { Stop-Process -Id $node.pid }
        }
        Write-Output 'Nodos del laboratorio detenidos. Datos y claves conservados; servicio 27017 sin cambios.'
    }
}
