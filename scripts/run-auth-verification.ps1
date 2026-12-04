
[CmdletBinding(DefaultParameterSetName = 'Phase5B')]
param(
    [Parameter(Mandatory = $true, ParameterSetName = 'Phase5B')][string]$CaCertificatePath,
    [Parameter(ParameterSetName = 'Phase5B')][switch]$SelfTest,
    [Parameter(Mandatory = $true, ParameterSetName = 'Workspace')][switch]$Workspace
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node.exe -ErrorAction Stop).Source
if (-not $Workspace) {
    if (-not (Test-Path -LiteralPath $CaCertificatePath -PathType Leaf)) {
        throw 'Select the project CA certificate file downloaded from Supabase Database Settings.'
    }
    $caFile = (Resolve-Path -LiteralPath $CaCertificatePath -ErrorAction Stop).Path
    if (-not $SelfTest -and -not (Test-Path -LiteralPath (Join-Path $root 'artifacts/phase5b/runtime/node_modules/postgres'))) {
        throw 'The existing Phase 5B PostgreSQL test client is unavailable.'
    }
}

$admin = $null
$db = $null
$adminPtr = [IntPtr]::Zero
$dbPtr = [IntPtr]::Zero
$process = $null
try {
    if ($SelfTest) {
        $admin = ConvertTo-SecureString ('  "sb_secret_' + 'partlink_synthetic_handoff_only"  ') -AsPlainText -Force
        $db = ConvertTo-SecureString '  synthetic-db!$%@:"^&''  ' -AsPlainText -Force
    } else {
        $admin = Read-Host 'Enter the development project secret API key (sb_secret_, hidden)' -AsSecureString
        if (-not $Workspace) { $db = Read-Host 'Enter the development project database password (hidden)' -AsSecureString }
    }
    if ($admin.Length -eq 0) { throw 'The masked Auth Admin key prompt was empty.' }
    if (-not $Workspace -and $db.Length -eq 0) { throw 'The masked database password prompt was empty.' }
    $adminPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($admin)
    if ($db) { $dbPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($db) }
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $node
    $start.Arguments = if ($Workspace) { 'scripts/verify-workspace-hosted.mjs' } else { 'scripts/verify-supabase-hosted.mjs' }
    if ($SelfTest) { $start.Arguments += ' --self-test' }
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.EnvironmentVariables['PARTLINK_VERIFICATION_LAUNCHER'] = 'partlink-masked-powershell-v1'
    $start.EnvironmentVariables['PARTLINK_VERIFICATION_ADMIN'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPtr)
    if ($db) {
        $start.EnvironmentVariables['PARTLINK_VERIFICATION_CA'] = $caFile
        $start.EnvironmentVariables['PARTLINK_VERIFICATION_DB'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbPtr)
    }
    try { $process = [Diagnostics.Process]::Start($start) }
    finally {
        $start.EnvironmentVariables.Remove('PARTLINK_VERIFICATION_ADMIN')
        $start.EnvironmentVariables.Remove('PARTLINK_VERIFICATION_DB')
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPtr)
        if ($dbPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPtr) }
        $adminPtr = [IntPtr]::Zero
        $dbPtr = [IntPtr]::Zero
        $admin.Dispose()
        if ($db) { $db.Dispose() }
        $admin = $null
        $db = $null
    }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) {
        throw 'Hosted verification stopped. Follow the diagnostic above before retrying.'
    }
} finally {
    if ($adminPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPtr) }
    if ($dbPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPtr) }
    if ($process) { $process.Dispose() }
    if ($admin) { $admin.Dispose() }
    if ($db) { $db.Dispose() }
}
