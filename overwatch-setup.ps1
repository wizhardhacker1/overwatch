$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$EnvFile = if ($env:OVERWATCH_ENV_FILE) { $env:OVERWATCH_ENV_FILE } else { Join-Path $Root ".env" }

function New-Secret {
  $bytes = New-Object byte[] 48
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes)
}

function Ensure-Var([string]$Key, [string]$Value) {
  if ((Test-Path $EnvFile) -and (Select-String -Path $EnvFile -Pattern "^$Key=" -Quiet)) {
    return
  }
  Add-Content -Path $EnvFile -Value "$Key=$Value"
}

if (-not (Test-Path $EnvFile)) {
  New-Item -Path $EnvFile -ItemType File | Out-Null
}

Ensure-Var "OVERWATCH_ENCRYPTION_KEY" (New-Secret)
Ensure-Var "SESSION_SECRET" (New-Secret)
Ensure-Var "ENROLLMENT_SECRET" (New-Secret)
Ensure-Var "OVERWATCH_ADMIN_USER" "admin"
Ensure-Var "OVERWATCH_ADMIN_PASSWORD" (New-Secret)
Ensure-Var "APP_NAME" "Overwatch"
Ensure-Var "ASSISTANT_NAME" "Overwatch"
Ensure-Var "OVERWATCH_DATA_DIR" "/data"

if ($env:OVERWATCH_SETUP_SKIP_COMPOSE -eq "1") {
  Write-Host "Secrets are ready in $EnvFile"
  exit 0
}

docker compose --env-file $EnvFile up --build -d
Write-Host "Overwatch is starting on http://localhost:3000"
