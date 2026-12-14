<#
.SYNOPSIS
Windows PowerShell equivalent for all Makefile targets in DocuCite.
.EXAMPLE
.\scripts\dev.ps1 test
.\scripts\dev.ps1 lint
.\scripts\dev.ps1 dev
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet("install", "dev", "dev-backend", "dev-frontend", "test", "lint", "format", "build", "up")]
    [string]$Task = "dev"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$VenvPython = Join-Path $RepoRoot "backend\.venv\Scripts\python.exe"
$VenvRuff = Join-Path $RepoRoot "backend\.venv\Scripts\ruff.exe"
$VenvPytest = Join-Path $RepoRoot "backend\.venv\Scripts\pytest.exe"
$VenvUvicorn = Join-Path $RepoRoot "backend\.venv\Scripts\uvicorn.exe"

if (-not (Test-Path $VenvPython)) {
    $VenvPython = "python"
    $VenvRuff = "ruff"
    $VenvPytest = "pytest"
    $VenvUvicorn = "uvicorn"
}

switch ($Task) {
    "install" {
        if (-not (Test-Path (Join-Path $RepoRoot "backend\.venv"))) {
            python -m venv (Join-Path $RepoRoot "backend\.venv")
            $VenvPython = Join-Path $RepoRoot "backend\.venv\Scripts\python.exe"
        }
        & $VenvPython -m pip install -r (Join-Path $RepoRoot "backend\requirements-dev.txt")
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        npm --prefix (Join-Path $RepoRoot "frontend") ci
        exit $LASTEXITCODE
    }
    "dev-backend" {
        & $VenvUvicorn app.main:app --app-dir (Join-Path $RepoRoot "backend") --reload --host 0.0.0.0 --port 8000
        exit $LASTEXITCODE
    }
    "dev-frontend" {
        npm --prefix (Join-Path $RepoRoot "frontend") run dev
        exit $LASTEXITCODE
    }
    "dev" {
        $backendJob = Start-Job -ScriptBlock {
            param($uvicorn, $backendDir)
            & $uvicorn app.main:app --app-dir $backendDir --reload --host 0.0.0.0 --port 8000
        } -ArgumentList $VenvUvicorn, (Join-Path $RepoRoot "backend")
        try {
            npm --prefix (Join-Path $RepoRoot "frontend") run dev
        } finally {
            Stop-Job $backendJob -ErrorAction SilentlyContinue
            Remove-Job $backendJob -Force -ErrorAction SilentlyContinue
        }
    }
    "test" {
        & $VenvPytest (Join-Path $RepoRoot "backend\tests") -v
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        npm --prefix (Join-Path $RepoRoot "frontend") test
        exit $LASTEXITCODE
    }
    "lint" {
        & $VenvRuff check (Join-Path $RepoRoot "backend\app") (Join-Path $RepoRoot "backend\tests")
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        & $VenvRuff format --check (Join-Path $RepoRoot "backend\app") (Join-Path $RepoRoot "backend\tests")
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        npm --prefix (Join-Path $RepoRoot "frontend") run lint
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        npm --prefix (Join-Path $RepoRoot "frontend") run format:check
        exit $LASTEXITCODE
    }
    "format" {
        & $VenvRuff check --fix (Join-Path $RepoRoot "backend\app") (Join-Path $RepoRoot "backend\tests")
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        & $VenvRuff format (Join-Path $RepoRoot "backend\app") (Join-Path $RepoRoot "backend\tests")
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        npm --prefix (Join-Path $RepoRoot "frontend") run format
        exit $LASTEXITCODE
    }
    "build" {
        npm --prefix (Join-Path $RepoRoot "frontend") run build
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        if (Get-Command docker -ErrorAction SilentlyContinue) {
            docker compose -f (Join-Path $RepoRoot "docker-compose.yml") build
            exit $LASTEXITCODE
        } else {
            Write-Warning "Docker is not installed; skipped 'docker compose build'."
        }
    }
    "up" {
        docker compose -f (Join-Path $RepoRoot "docker-compose.yml") up --build
        exit $LASTEXITCODE
    }
}
