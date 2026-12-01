param([switch]$CheckFiles)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$project = 'zfbetdpwvkszwslmcrgp'
$migration = '20261129144446_partlink_workspace_sync.sql'
$approved = '4ee85a36c9b8d82a7edd775069560e707cf5a547231d44eb87eff51df245a4a4'
$applied = @{
    '20261128191441_partlink_catalogue.sql' = 'b2e97449435a4e2aed5ca4c237ac45b1833c9fa41553c305fcd31269296711dd'
    '20261128191444_partlink_accounts_and_repairs.sql' = '7651b856812060458858738c87933a0e6c2e8700feb37809e436c586fca342e6'
    '20261128191446_partlink_sourcing.sql' = '403db81d07299f2d9286af91d5f45d17697edc3dce3d867d3c0dd4a49b0c5e14'
}
function Test-ReviewedFiles {
    $files = @(Get-ChildItem -LiteralPath (Join-Path $root 'supabase/migrations') -File -Filter '*.sql')
    if ($files.Count -ne 4) { throw 'Unexpected migration inventory.' }
    foreach ($file in $files) {
        if ($file.Name -ceq $migration) {
            if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne $approved) { throw 'Approved SQL checksum changed.' }
        } else {
            # The historical review hashed Git's LF content. Windows can check it out with CRLF.
            $bytes = [Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($file.FullName).Replace("`r`n", "`n"))
            $sha = [Security.Cryptography.SHA256]::Create()
            try { $digest = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '') }
            finally { $sha.Dispose() }
            if ($digest -ne $applied[$file.Name]) { throw "Applied migration differs from review: $($file.Name)" }
        }
    }
}
Test-ReviewedFiles
if ($CheckFiles) { Write-Output 'All four migration checksums match the review.'; return }

$cli = Get-Command supabase.exe -ErrorAction SilentlyContinue
$bin = if ($cli) { $cli.Source } else {
    Join-Path $env:LOCALAPPDATA 'npm-cache/_npx/451c0091d66c5e16/node_modules/@supabase/cli-windows-x64/bin/supabase.exe'
}
if ((& $bin --version | Out-String).Trim() -cne '3.4.0') { throw 'Expected reviewed Supabase CLI 3.4.0.' }
$ca = (Resolve-Path (Join-Path $env:USERPROFILE 'Downloads/prod-ca-2021.crt')).Path
$endpoint = "postgresql://postgres.$project@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=verify-full"
$artifacts = [IO.Directory]::CreateDirectory((Join-Path $root 'artifacts/phase5d-verification'))
$evidence = Join-Path $artifacts.FullName 'hosted-migration-status.txt'
function Record([string]$line) {
    [IO.File]::AppendAllText($evidence, $line + [Environment]::NewLine)
    Write-Host $line
}

# Use the Phase 5B Session Pooler pattern: password-free arguments and a
# masked password transferred only to the database CLI child process.
function Invoke-ReviewedCli([string]$mode) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $bin
    $start.Arguments = "db push --remote=$endpoint --skip-vault $mode"
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.EnvironmentVariables['PGSSLROOTCERT'] = $ca
    $start.EnvironmentVariables['SUPABASE_DB_SEED_ENABLED'] = 'false'
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try {
        $start.EnvironmentVariables['PGPASSWORD'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $child = [Diagnostics.Process]::Start($start)
    } finally {
        $start.EnvironmentVariables.Remove('PGPASSWORD')
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
    try {
        $stdout = $child.StandardOutput.ReadToEndAsync()
        $stderr = $child.StandardError.ReadToEndAsync()
        if (-not $child.WaitForExit(120000)) {
            $child.Kill()
            throw 'CLI timed out. Inspect hosted migration history before retrying.'
        }
        $output = $stdout.Result + [Environment]::NewLine + $stderr.Result
        if ($child.ExitCode -ne 0) {
            if ($output -match '(?i)client password must be a string') { throw 'The CLI did not receive the database password.' }
            if ($output -match '(?i)password authentication failed|invalid password|invalid server signature|WRONG_PASSWORD') { throw 'The Session Pooler rejected the database login.' }
            if ($output -match '(?i)certificate|self.signed|sslrootcert') { throw 'Certificate verification failed.' }
            if ($output -match '(?i)SCRAM') { throw 'Session Pooler SCRAM authentication did not complete.' }
            throw "CLI failed during $mode (exit $($child.ExitCode)). Inspect hosted history before retrying."
        }
        return $output
    } finally { $child.Dispose() }
}

Record "Attempt $([DateTime]::UtcNow.ToString('o')). Target partlink-ai-dev ($project). Approved SHA-256 $approved."
$secret = Read-Host 'Enter the project database password for the Session Pooler (hidden)' -AsSecureString
try {
    if (-not $secret.Length) { throw 'Password entry was empty.' }
    Test-ReviewedFiles
    $preview = Invoke-ReviewedCli '--dry-run'
    $pending = @([regex]::Matches($preview, '\b\d{14}_[A-Za-z0-9_.-]+\.sql\b') |
        ForEach-Object { $_.Value } | Select-Object -Unique)
    if ($pending.Count -ne 1 -or $pending[0] -cne $migration) { throw 'CLI preview did not list exactly the approved migration.' }
    Record "CLI dry run passed. Sole pending file: $migration"
    Test-ReviewedFiles
    $null = Invoke-ReviewedCli '--yes'
    Record 'CLI apply exited successfully. Independent hosted verification pending.'
} catch {
    Record $_.Exception.Message
    exit 1
} finally { $secret.Dispose() }
