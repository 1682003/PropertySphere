param(
    [string]$OutputDirectory = ""
)

$ErrorActionPreference = "Stop"

$container = "propertiesphere-postgres"
$database = "propertiesphere"
$dbUser = "propertiesphere_app"

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = Join-Path (Split-Path $PSScriptRoot -Parent) "backups"
}

New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupName = "propertiesphere-$timestamp.dump"
$containerFile = "/tmp/$backupName"
$hostFile = Join-Path $OutputDirectory $backupName

$containerStatus = docker inspect $container --format "{{.State.Status}}"
if ($LASTEXITCODE -ne 0 -or $containerStatus -ne "running") {
    throw "PostgreSQL container is not running."
}

Write-Host "Starting PostgreSQL custom-format backup..."

docker exec $container pg_dump `
    -U $dbUser `
    -d $database `
    -Fc `
    -f $containerFile

if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed."
}

docker cp "${container}:${containerFile}" $hostFile

if ($LASTEXITCODE -ne 0) {
    throw "Could not copy backup from PostgreSQL container."
}

docker exec $container rm -f $containerFile | Out-Null

if (-not (Test-Path $hostFile)) {
    throw "Backup file was not created."
}

$fileInfo = Get-Item $hostFile
if ($fileInfo.Length -le 0) {
    throw "Backup file is empty."
}

Get-FileHash $hostFile -Algorithm SHA256 |
    Format-List Algorithm, Hash, Path

Write-Host "Backup successfully created: $hostFile" -ForegroundColor Green
Write-Host "Backup size: $($fileInfo.Length) bytes"