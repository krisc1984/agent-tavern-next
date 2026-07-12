[CmdletBinding()]
param(
    [ValidateSet('fake', 'rpc', 'oh-my-pi')]
    [string]$Runtime = 'fake',
    [switch]$Install
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    throw 'pnpm was not found. Install Node.js LTS and run: corepack enable'
}

if ($Install -or -not (Test-Path (Join-Path $ProjectRoot 'node_modules'))) {
    Write-Host 'Installing dependencies...' -ForegroundColor Cyan
    pnpm install
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$env:AGENT_TAVERN_RUNTIME = $Runtime
Write-Host "Starting Agent Tavern Next ($Runtime runtime)..." -ForegroundColor Green
Write-Host 'Web: http://127.0.0.1:5173  Gateway: http://127.0.0.1:8787' -ForegroundColor DarkGray
pnpm dev
exit $LASTEXITCODE
