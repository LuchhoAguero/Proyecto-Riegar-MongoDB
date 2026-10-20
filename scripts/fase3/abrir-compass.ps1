param([ValidateSet('admin','app','anonimo')][string]$Cuenta = 'admin')
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$privateDir = Join-Path $projectRoot '.local\fase3'
$credentials = Get-Content -Raw -LiteralPath (Join-Path $privateDir 'credenciales.json') | ConvertFrom-Json
$compassExe = Join-Path $env:LOCALAPPDATA 'MongoDBCompass\MongoDBCompass.exe'
$versioned = Get-ChildItem -LiteralPath (Join-Path $env:LOCALAPPDATA 'MongoDBCompass') -Directory -Filter 'app-*' |
    Where-Object { $_.Name -match '^app-\d+\.\d+\.\d+$' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'MongoDBCompass.exe')) } |
    Sort-Object { [version]$_.Name.Substring(4) } -Descending | Select-Object -First 1
if ($versioned) { $compassExe = Join-Path $versioned.FullName 'MongoDBCompass.exe' }
if (-not (Test-Path -LiteralPath $compassExe)) { throw 'No se encontro Compass en su ubicacion habitual.' }
$definitions = @(
    @{ key = 'admin'; id = '36828e65-a7c5-47da-922e-77c91ccf116a'; name = 'RiegAR Fase 3 - Administrador' },
    @{ key = 'app'; id = 'bb03b486-3317-41eb-b207-373052b160f2'; name = 'RiegAR Fase 3 - Aplicacion' },
    @{ key = 'anonimo'; id = '216cb01a-ab6b-4778-97de-0d62a16f5744'; name = 'RiegAR Fase 3 - Sin autenticacion' }
)
$connections = @()
foreach ($definition in $definitions) {
    $hostsAndOptions = 'localhost:27117,localhost:27118/riegar_db?replicaSet=riegarRS&serverSelectionTimeoutMS=3000&retryWrites=false'
    if ($definition.key -eq 'anonimo') { $uri = 'mongodb://' + $hostsAndOptions }
    else {
        $account = $credentials.($definition.key)
        $uri = 'mongodb://' + [Uri]::EscapeDataString($account.user) + ':' + [Uri]::EscapeDataString($account.password) + '@' + $hostsAndOptions + '&authSource=' + $account.authSource
    }
    $connections += @{
        id = $definition.id
        connectionOptions = @{ connectionString = $uri }
        favorite = @{ name = $definition.name; color = 'color5' }
    }
}
# Formato oficial de conexiones de Compass. El archivo privado nunca se publica.
# Solo se pasa la ruta en los argumentos del proceso, no las credenciales.
$config = @{ type = 'Compass Connections'; version = @{ '$numberInt' = '1' }; connections = $connections }
$configPath = Join-Path $privateDir 'compass-conexiones.json'
[IO.File]::WriteAllText($configPath, (ConvertTo-Json -InputObject $config -Depth 10), (New-Object Text.UTF8Encoding($false)))
$selected = $definitions | Where-Object key -eq $Cuenta
# Se abre una herramienta interactiva solicitada por el usuario, con ventana visible.
Start-Process -FilePath $compassExe -ArgumentList @('--file', ('"' + $configPath + '"'), $selected.id) -WindowStyle Normal | Out-Null
Write-Output ('Abriendo Compass: ' + $selected.name + '. Credenciales leidas del archivo privado.')
