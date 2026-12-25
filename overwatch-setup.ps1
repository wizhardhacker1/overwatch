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

function Read-Hidden([string]$Label) {
  if ($Label) { Write-Host -NoNewline $Label }
  $secure = Read-Host -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

$script:PasswordEntered = $false

function Read-InteractiveSetup {
  if ($env:OVERWATCH_SETUP_NONINTERACTIVE -eq "1") { return }
  if ([Console]::IsInputRedirected) { return }
  $username = Read-Host "Admin username [admin]"
  if (-not $username) { $username = "admin" }
  $password = Read-Hidden "Admin password (min 12 chars): "
  $confirm = Read-Hidden "Confirm admin password: "
  if ($password -ne $confirm) { throw "Passwords did not match." }
  if ($password.Length -lt 12) { throw "Admin password must be at least 12 characters." }
  if (-not (Select-String -Path $EnvFile -Pattern "^OVERWATCH_ADMIN_USER=" -Quiet)) {
    Ensure-Var "OVERWATCH_ADMIN_USER" $username
  }
  if (-not (Select-String -Path $EnvFile -Pattern "^OVERWATCH_ADMIN_PASSWORD=" -Quiet)) {
    Ensure-Var "OVERWATCH_ADMIN_PASSWORD" $password
    $script:PasswordEntered = $true
  }
  $llm = Read-Hidden "Optional xAI API key (leave blank to skip): "
  if ($llm) { Ensure-Var "XAI_API_KEY" $llm }
  $gh = Read-Hidden "Optional GitHub token (leave blank to skip): "
  if ($gh) { Ensure-Var "GITHUB_TOKEN" $gh }
}

function Write-EnvFile {
  if (-not (Test-Path $EnvFile)) {
    New-Item -Path $EnvFile -ItemType File | Out-Null
  }
  Ensure-Var "OVERWATCH_ENCRYPTION_KEY" (New-Secret)
  Ensure-Var "SESSION_SECRET" (New-Secret)
  Ensure-Var "ENROLLMENT_SECRET" (New-Secret)
  Read-InteractiveSetup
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
$adminUser = "admin"
if (Test-Path $EnvFile) {
  $line = Select-String -Path $EnvFile -Pattern "^OVERWATCH_ADMIN_USER=" | Select-Object -First 1
  if ($line) { $adminUser = ($line.Line -split "=", 2)[1] }
}
Write-Host "Overwatch is starting on http://localhost:3000"
Write-Host "Admin username: $adminUser"
if ($script:PasswordEntered) {
  Write-Host "Admin password: the password you just entered. It is stored in $EnvFile."
} else {
  Write-Host "Admin password is stored in $EnvFile. It is not printed here."
}
