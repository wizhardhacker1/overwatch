$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$EnvFile = if ($env:OVERWATCH_ENV_FILE) { $env:OVERWATCH_ENV_FILE } else { Join-Path $Root ".env" }
$MinFreeGb = if ($env:OVERWATCH_SETUP_MIN_FREE_GB) { [int]$env:OVERWATCH_SETUP_MIN_FREE_GB } else { 4 }
$ComposeCmd = $null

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

function Get-ComposeMajor([string]$Text) {
  if ($Text -match '(\d+)\.\d+') { return [int]$Matches[1] }
  return 0
}

function Write-ComposeHelp {
  Write-Host "Docker Compose v2 is required. Install Docker Desktop on Windows or macOS, which includes Compose v2."
  Write-Host "Debian/Ubuntu/Kali: sudo apt-get install -y docker-compose-plugin"
  Write-Host "Fedora/RHEL: sudo dnf install -y docker-compose-plugin"
  Write-Host "Arch: sudo pacman -S docker-compose"
}

function Test-Preflight {
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw "git is required. Install git, then run this script again."
  }
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker is required. Install Docker Desktop, then run this script again."
  }
  try {
    docker info | Out-Null
  } catch {
    throw "Docker is installed, but the daemon is not reachable. Start Docker Desktop, then run this script again."
  }

  $pluginOk = $false
  try {
    $plugin = docker compose version 2>$null
    if ((Get-ComposeMajor "$plugin") -ge 2) {
      $script:ComposeCmd = @("docker", "compose")
      $pluginOk = $true
    }
  } catch {
    $pluginOk = $false
  }

  if (-not $pluginOk) {
    if (Get-Command docker-compose -ErrorAction SilentlyContinue) {
      $standalone = docker-compose version 2>$null
      if (-not $standalone) { $standalone = docker-compose --version 2>$null }
      $major = Get-ComposeMajor "$standalone"
      if ($major -ge 2) {
        $script:ComposeCmd = @("docker-compose")
      } elseif ($major -eq 1) {
        Write-ComposeHelp
        throw "Found docker-compose v1, which is not supported. Install Compose v2."
      }
    }
  }

  if (-not $ComposeCmd) {
    Write-ComposeHelp
    throw "Docker Compose v2 was not found."
  }

  $root = docker info --format "{{.DockerRootDir}}"
  if (-not $root -or -not (Test-Path $root)) { $root = $Root }
  $drive = Get-PSDrive -Name ((Get-Item $root).PSDrive.Name)
  $freeGb = [math]::Floor($drive.Free / 1GB)
  if ($freeGb -lt $MinFreeGb) {
    throw "Only $freeGb GB free on $root. Overwatch needs about $MinFreeGb GB. Run: docker system prune -af"
  }
}

function Write-EnvFile {
  if (-not (Test-Path $EnvFile)) {
    New-Item -Path $EnvFile -ItemType File | Out-Null
  }
  Ensure-Var "OVERWATCH_ENCRYPTION_KEY" (New-Secret)
  Ensure-Var "SESSION_SECRET" (New-Secret)
  Ensure-Var "ENROLLMENT_SECRET" (New-Secret)
  Ensure-Var "OVERWATCH_ADMIN_USER" "admin"
  if (-not (Select-String -Path $EnvFile -Pattern "^OVERWATCH_ADMIN_PASSWORD=" -Quiet)) {
    Ensure-Var "OVERWATCH_ADMIN_PASSWORD" (New-Secret)
    Write-Host "Wrote a generated admin password to $EnvFile"
  }
  Ensure-Var "APP_NAME" "Overwatch"
  Ensure-Var "ASSISTANT_NAME" "Overwatch"
  Ensure-Var "OVERWATCH_DATA_DIR" "/data"
}

if ($env:OVERWATCH_SETUP_SKIP_COMPOSE -ne "1") {
  Test-Preflight
}

Write-EnvFile

if ($env:OVERWATCH_SETUP_SKIP_COMPOSE -eq "1") {
  Write-Host "Secrets are ready in $EnvFile"
  exit 0
}

if ($env:OVERWATCH_SETUP_PREFLIGHT_ONLY -eq "1") {
  Write-Host ("Compose command: " + ($ComposeCmd -join " "))
  exit 0
}

if ($ComposeCmd.Count -eq 1) {
  & $ComposeCmd[0] --env-file $EnvFile up --build -d
} else {
  & $ComposeCmd[0] $ComposeCmd[1] --env-file $EnvFile up --build -d
}
Write-Host "Overwatch is starting on http://localhost:3000"
