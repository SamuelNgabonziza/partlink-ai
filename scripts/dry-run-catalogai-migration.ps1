param([switch]$CheckFiles)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$project = 'zfbetdpwvkszwslmcrgp'
$migration = '20261205090000_catalogai_private_imports.sql'
$approved = [ordered]@{
    '20261128191441_partlink_catalogue.sql' = 'b2e97449435a4e2aed5ca4c237ac45b1833c9fa41553c305fcd31269296711dd'
    '20261128191444_partlink_accounts_and_repairs.sql' = '7651b856812060458858738c87933a0e6c2e8700feb37809e436c586fca342e6'
    '20261128191446_partlink_sourcing.sql' = '403db81d07299f2d9286af91d5f45d17697edc3dce3d867d3c0dd4a49b0c5e14'
    '20261129144446_partlink_workspace_sync.sql' = '4ee85a36c9b8d82a7edd775069560e707cf5a547231d44eb87eff51df245a4a4'
    '20261205090000_catalogai_private_imports.sql' = '09a951417fa6b16c0af719af648f9815469d4830868f99bb34c05ed435a61fd5'
}

function Test-ReviewedFiles {
    $files = @(Get-ChildItem -LiteralPath (Join-Path $root 'supabase/migrations') -File -Filter '*.sql')
    if ($files.Count -ne $approved.Count) { throw 'Unexpected migration inventory.' }
    foreach ($file in $files) {
        $bytes = [Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($file.FullName).Replace("`r`n", "`n"))
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $digest = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '') }
        finally { $sha.Dispose() }
        if ($digest -ne $approved[$file.Name]) { throw "Migration differs from the review: $($file.Name)" }
    }
}

Test-ReviewedFiles
Write-Output "Reviewed SHA-256 (LF): $($approved[$migration])"
if ($CheckFiles) { return }

$cli = Get-Command supabase.exe -ErrorAction SilentlyContinue
$bin = if ($cli) { $cli.Source } else {
    Join-Path $env:LOCALAPPDATA 'npm-cache/_npx/451c0091d66c5e16/node_modules/@supabase/cli-windows-x64/bin/supabase.exe'
}
if ((& $bin --version | Out-String).Trim() -cne '3.4.0') { throw 'Expected reviewed Supabase CLI 3.4.0.' }
$ca = (Resolve-Path (Join-Path $env:USERPROFILE 'Downloads/prod-ca-2021.crt')).Path
$endpoint = "postgresql://postgres.$project@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=verify-full"

function Invoke-ReadOnlyCli([string]$command) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $bin
    $start.Arguments = "$command --remote=$endpoint"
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
            throw 'Session Pooler check timed out.'
        }
        if ($child.ExitCode -ne 0) { throw "Session Pooler check failed (exit $($child.ExitCode)). Check the project login and TLS certificate locally." }
        return $stdout.Result + [Environment]::NewLine + $stderr.Result
    } finally { $child.Dispose() }
}

$secret = Read-Host 'Enter the project database password for the Session Pooler (hidden)' -AsSecureString
try {
    if (-not $secret.Length) { throw 'Password entry was empty.' }
    $history = Invoke-ReadOnlyCli 'migration list'
    $rows = @([regex]::Matches($history, '(?m)^\s*(?<local>\d{14})?\s*\|\s*(?<remote>\d{14})?\s*\|'))
    $remote = @($rows | ForEach-Object { $_.Groups['remote'].Value } | Where-Object { $_ })
    $expected = @($approved.Keys | Where-Object { $_ -ne $migration } | ForEach-Object { $_.Substring(0, 14) })
    if (($remote -join ',') -ne ($expected -join ',')) { throw 'Remote history differs from the four reviewed versions. Stop and inspect migration history.' }

    Test-ReviewedFiles
    $preview = Invoke-ReadOnlyCli 'db push --skip-vault --dry-run'
    $pending = @([regex]::Matches($preview, '\b\d{14}_[A-Za-z0-9_.-]+\.sql\b') |
        ForEach-Object { $_.Value } | Select-Object -Unique)
    if ($pending.Count -ne 1 -or $pending[0] -cne $migration) { throw 'Dry run did not list exactly the reviewed CatalogAI migration.' }
    Write-Output "Dry run passed. Sole pending file: $migration"
} finally { $secret.Dispose() }
