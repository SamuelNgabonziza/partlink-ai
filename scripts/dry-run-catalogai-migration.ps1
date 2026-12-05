param([switch]$CheckFiles, [string]$ApplyApproved, [switch]$ReverseSourcing, [switch]$VerifyApplied)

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
if ($VerifyApplied -and (-not $ReverseSourcing -or $ApplyApproved -or $CheckFiles)) {
    throw 'Use VerifyApplied only for reverse sourcing without an apply or checksum-only flag.'
}

if ($ReverseSourcing) {
    $migration = '20261205103000_partlink_reverse_sourcing.sql'
    $approved.Add($migration, 'bcb2041ce588448226651069ddf02895c2fe514d46c924e2068dcd46ee49d8d9')
    $exactFile = Join-Path $root "supabase/migrations/$migration"
    if ((Get-FileHash -LiteralPath $exactFile -Algorithm SHA256).Hash -ne $approved[$migration]) {
        throw 'The reverse sourcing migration differs from the exact reviewed bytes.'
    }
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
if ($ApplyApproved) {
    $exactFile = Join-Path $root "supabase/migrations/$migration"
    if ($CheckFiles -or $ApplyApproved -cne $approved[$migration] -or (Get-FileHash -LiteralPath $exactFile -Algorithm SHA256).Hash -ne $ApplyApproved) {
        throw 'Hosted apply requires the exact approved SHA-256 and reviewed file bytes.'
    }
}
if ($CheckFiles) { return }

$cli = Get-Command supabase.exe -ErrorAction SilentlyContinue
$bin = if ($cli) { $cli.Source } else {
    Join-Path $env:LOCALAPPDATA 'npm-cache/_npx/451c0091d66c5e16/node_modules/@supabase/cli-windows-x64/bin/supabase.exe'
}
if ((& $bin --version | Out-String).Trim() -cne '3.4.0') { throw 'Expected reviewed Supabase CLI 3.4.0.' }
$ca = (Resolve-Path (Join-Path $env:USERPROFILE 'Downloads/prod-ca-2021.crt')).Path
$pooler = 'aws-1-eu-west-1.pooler.supabase.com'
$endpoint = "postgresql://postgres.$project@${pooler}:5432/postgres?sslmode=verify-full"

function Invoke-ProtectedProcess([string]$file, [string]$arguments, [hashtable]$environment, [string]$passwordVariable) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $file
    $start.Arguments = $arguments
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    foreach ($key in $environment.Keys) { $start.EnvironmentVariables[$key] = $environment[$key] }
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try {
        $start.EnvironmentVariables[$passwordVariable] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $child = [Diagnostics.Process]::Start($start)
    } finally {
        $start.EnvironmentVariables.Remove($passwordVariable)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
    try {
        $stdout = $child.StandardOutput.ReadToEndAsync()
        $stderr = $child.StandardError.ReadToEndAsync()
        if (-not $child.WaitForExit(120000)) {
            $child.Kill()
            throw 'Session Pooler check timed out.'
        }
        return @{ Code = $child.ExitCode; Output = $stdout.Result; Diagnostic = $stderr.Result }
    } finally { $child.Dispose() }
}

function Invoke-SessionCli([string]$command) {
    $result = Invoke-ProtectedProcess $bin "$command --output-format json --remote=$endpoint" @{
        PGSSLROOTCERT = $ca; SUPABASE_DB_SEED_ENABLED = 'false'
    } 'PGPASSWORD'
    if ($result.Code -ne 0) { throw "Session Pooler CLI failed during '$command' (exit $($result.Code)). Inspect hosted state before retrying." }
    $data = ConvertFrom-Json -InputObject $result.Output
    if ($data.target.kind -ne 'db-url' -or $data.target.host -ne $pooler -or $data.target.port -ne 5432) {
        throw 'The CLI did not confirm the reviewed Session Pooler target.'
    }
    return $data
}

function Test-History([bool]$applied) {
    $history = Invoke-SessionCli 'migration list'
    $expected = @($approved.Keys | ForEach-Object { $_.Substring(0, 14) })
    $local = @($history.migrations | ForEach-Object { $_.local })
    $remote = @($history.migrations | ForEach-Object { $_.remote })
    $expectedRemote = $expected.Clone()
    if (-not $applied) { $expectedRemote[-1] = '' }
    if (($local -join ',') -ne ($expected -join ',') -or ($remote -join ',') -ne ($expectedRemote -join ',')) {
        throw 'Local or remote migration history differs from the reviewed sequence.'
    }
}

function Invoke-Verification([string]$mode) {
    $script = if ($ReverseSourcing) { 'scripts/verify-reverse-sourcing-hosted.mjs' } else { 'scripts/verify-catalogai-hosted.mjs' }
    $envVars = if ($ReverseSourcing) { @{ PARTLINK_SOURCING_CA = $ca } } else { @{ PARTLINK_CATALOGAI_CA = $ca } }
    $envName = if ($ReverseSourcing) { 'PARTLINK_SOURCING_DB_PASSWORD' } else { 'PARTLINK_CATALOGAI_DB' }
    $verification = Invoke-ProtectedProcess $node "$script $mode" $envVars $envName
    $verification.Output.Trim() | Write-Output
    if ($verification.Code -ne 0) { throw $verification.Diagnostic.Trim() }
}

if ($ApplyApproved -or $VerifyApplied) {
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    if (-not (Test-Path -LiteralPath (Join-Path $root 'artifacts/phase5b/runtime/node_modules/postgres'))) {
        throw 'The existing PostgreSQL verification client is unavailable.'
    }
}

$secret = Read-Host 'Enter the project database password for the Session Pooler (hidden)' -AsSecureString
try {
    if (-not $secret.Length) { throw 'Password entry was empty.' }
    if ($VerifyApplied) {
        Test-History $true
        Invoke-Verification ''
        return
    }
    Test-History $false
    if ($ApplyApproved) { Invoke-Verification '--preflight' }

    Test-ReviewedFiles
    $preview = Invoke-SessionCli 'db push --skip-vault --dry-run'
    if ($preview.dryRun -ne $true -or $preview.upToDate -ne $false -or ($preview.migrations -join ',') -cne $migration -or
        $preview.seeds.Count -ne 0 -or $preview.roles.Count -ne 0) { throw 'Dry run did not list exactly the reviewed migration with no seed or role changes.' }
    Write-Output "Dry run passed. The sole pending file is $migration; no seeds or roles are pending."
    if ($ApplyApproved) {
        if ($ReverseSourcing) { Test-History $false }
        Test-ReviewedFiles
        if ((Get-FileHash -LiteralPath $exactFile -Algorithm SHA256).Hash -ne $ApplyApproved) { throw 'Approved migration bytes changed.' }
        $result = Invoke-SessionCli 'db push --skip-vault --yes'
        if ($result.dryRun -ne $false -or ($result.migrations -join ',') -cne $migration -or $result.seeds.Count -ne 0 -or $result.roles.Count -ne 0) {
            throw 'Apply reported an unexpected result. Inspect hosted history before any retry.'
        }
        Write-Output "Apply reported only $migration."
        Test-History $true
        Invoke-Verification ''
    }
} finally { $secret.Dispose() }
