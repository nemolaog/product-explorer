param([ValidateSet('up','down','verify','status')][string]$Action='up')
$ErrorActionPreference = 'Stop'
$originalPath = $env:Path
Push-Location (Split-Path $PSScriptRoot)
try {
  $env:Path = "$env:SystemRoot\System32;$env:SystemRoot"
  $cmd = switch ($Action) {
    'up' { 'docker compose up --build --wait && docker compose logs --follow --tail=10' }
    'status' { 'docker compose ps' }
    'down' { 'docker compose down' }
    'verify' { 'bash scripts/verify-compose.sh' }
  }
  $prefix = 'export COMPOSE_PROJECT_NAME=explorercheck COMPOSE_ENV_FILES=/root/explorer-check.env; '
  wsl.exe -d ExplorerDocker -u root -- bash -ec ($prefix + $cmd)
  if ($LASTEXITCODE -ne 0) { throw "Compose returned $LASTEXITCODE" }
} finally {
  $env:Path = $originalPath
  Pop-Location
}
