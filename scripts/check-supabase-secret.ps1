[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('Match', 'Revoked')][string]$Mode)

$ErrorActionPreference = 'Stop'

function Read-MaskedKey([string]$Prompt) {
    $secret = Read-Host $Prompt -AsSecureString
    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
        $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
        if ($value -cnotmatch '^sb_secret_[A-Za-z0-9_-]+$') {
            throw 'Expected a Supabase secret API key.'
        }
        return $value
    } finally {
        if ($pointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        }
        $secret.Dispose()
    }
}

$exposed = $null
$candidate = $null
try {
    $exposed = Read-MaskedKey 'Paste the previously exposed key (hidden), then press Enter'
    if ($Mode -eq 'Match') {
        $candidate = Read-MaskedKey 'Paste the candidate key from the Supabase dashboard (hidden), then press Enter'
        if (-not [string]::Equals($exposed, $candidate, [StringComparison]::Ordinal)) {
            throw 'Different keys. Leave this dashboard credential in place.'
        }
        Write-Output 'Exact match. The dashboard row is the exposed credential.'
        return
    }

    Add-Type -AssemblyName System.Net.Http
    $handler = [System.Net.Http.HttpClientHandler]::new()
    $handler.AllowAutoRedirect = $false
    $client = [System.Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(15)
    $request = [System.Net.Http.HttpRequestMessage]::new(
        [System.Net.Http.HttpMethod]::Get,
        'https://zfbetdpwvkszwslmcrgp.supabase.co/auth/v1/admin/users?page=1&per_page=1'
    )
    $response = $null
    try {
        if (-not $request.Headers.TryAddWithoutValidation('apikey', $exposed)) {
            throw 'Unable to prepare the API key header.'
        }
        try {
            $response = $client.SendAsync($request, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
        } catch {
            throw 'Supabase could not be reached. Revocation is unverified.'
        }
        $status = [int]$response.StatusCode
        if ($status -in @(401, 403)) {
            Write-Output "The entered credential was rejected by the project's Auth Admin endpoint (HTTP $status)."
        } elseif ($response.IsSuccessStatusCode) {
            throw "The entered credential still has Auth Admin access (HTTP $status)."
        } else {
            throw "Auth Admin returned HTTP $status. Revocation is unverified."
        }
    } finally {
        if ($response) { $response.Dispose() }
        $request.Dispose()
        $client.Dispose()
    }
} finally {
    $candidate = $null
    $exposed = $null
}
