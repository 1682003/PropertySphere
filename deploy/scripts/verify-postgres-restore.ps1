param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile
)

$ErrorActionPreference = "Stop"

$container = "propertiesphere-postgres"
$timestamp = Get-Date -Format "yyyyMMddHHmmss"
$testDatabase = "propertiesphere_restore_test_$timestamp"
$containerBackup = "/tmp/$testDatabase.dump"

if (-not (Test-Path $BackupFile)) {
    throw "Backup file does not exist."
}

$backup = Get-Item $BackupFile
if ($backup.Length -le 0) {
    throw "Backup file is empty."
}

Write-Host "Checking backup archive..."

docker cp $BackupFile "${container}:$containerBackup"
if ($LASTEXITCODE -ne 0) {
    throw "Could not copy backup to database container."
}

$created = $false

try {
    Write-Host "Creating isolated temporary database: $testDatabase"

    docker exec $container psql `
        -U postgres `
        -d postgres `
        -v ON_ERROR_STOP=1 `
        -c "CREATE DATABASE $testDatabase"

    if ($LASTEXITCODE -ne 0) {
        throw "Could not create isolated restore database. Check PostgreSQL admin role permissions."
    }

    $created = $true

    Write-Host "Restoring backup into isolated database..."

    docker exec $container pg_restore `
        -U postgres `
        -d $testDatabase `
        --no-owner `
        --no-privileges `
        --exit-on-error `
        $containerBackup

    if ($LASTEXITCODE -ne 0) {
        throw "pg_restore failed."
    }

    Write-Host "Checking restored database tables..."

    $tableOutput = docker exec $container psql `
        -U postgres `
        -d $testDatabase `
        -At `
        -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';"

    if ($LASTEXITCODE -ne 0) {
        throw "Could not inspect restored database."
    }

    $tableCount = [int](($tableOutput | Select-Object -Last 1).Trim())

    if ($tableCount -lt 1) {
        throw "Restore verification failed: no public tables found."
    }

    Write-Host "Restored public tables: $tableCount" -ForegroundColor Green

    Write-Host "Isolated restore verification PASSED." -ForegroundColor Green
}
finally {
    if ($created) {
        Write-Host "Removing only the temporary verification database..."

        docker exec $container psql `
            -U postgres `
            -d postgres `
            -v ON_ERROR_STOP=1 `
            -c "DROP DATABASE IF EXISTS $testDatabase"

        if ($LASTEXITCODE -ne 0) {
            Write-Warning "Temporary restore database cleanup failed. Inspect $testDatabase manually."
        }
    }

    docker exec $container rm -f $containerBackup | Out-Null
}