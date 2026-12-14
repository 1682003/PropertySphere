$ErrorActionPreference = "Continue"

$checks = @(
    @{
        Name = "Frontend"
        Url = "http://127.0.0.1:13013"
    },
    @{
        Name = "Backend"
        Url = "http://127.0.0.1:14013/health"
    },
    @{
        Name = "Nginx reverse proxy"
        Url = "http://127.0.0.1:18080/proxy-health"
    }
)

$results = @()

foreach ($check in $checks) {
    $status = "FAILED"
    $detail = ""

    try {
        $response = Invoke-WebRequest `
            -Uri $check.Url `
            -Method GET `
            -TimeoutSec 10 `
            -UseBasicParsing

        if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400) {
            $status = "HEALTHY"
            $detail = "HTTP $($response.StatusCode)"
        }
        else {
            $detail = "HTTP $($response.StatusCode)"
        }
    }
    catch {
        $detail = $_.Exception.Message
    }

    $results += [PSCustomObject]@{
        Service = $check.Name
        Status = $status
        Detail = $detail
        CheckedAt = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    }
}

$results | Format-Table -AutoSize

Write-Host "`nDocker service status:" -ForegroundColor Cyan
docker compose ps

$results | ConvertTo-Json -Depth 4 |
    Set-Content "deploy/monitoring/latest-health-report.json" -Encoding UTF8

$results