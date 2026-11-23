# Run interactively under PowerShell 7. Contains no credentials.
# age reads the passphrase directly from the console, without echoing it.
$ErrorActionPreference = 'Stop'
Set-PSDebug -Off
$recovery = Join-Path $env:LOCALAPPDATA 'Researcher\RecoveryKeys'
$base = 'development-20261117T021906Z'
$age = Join-Path $env:LOCALAPPDATA 'Researcher\BackupTools\age-1.3.2\age\age.exe'
$output = Join-Path $recovery ($base + '.portable.age')
$status = Join-Path $recovery ($base + '.portable-status.txt')
$identity = $null; $zotero = $null; $payload = $null; $child = $null
try {
    if (Test-Path -LiteralPath $output) { throw 'Existing portable package must not be overwritten.' }
    if (!(Get-Acl -LiteralPath $recovery).AreAccessRulesProtected) { throw 'Recovery directory must have protected permissions.' }
    Write-Host 'Create a portable Scholarium recovery package.'
    Write-Host 'Use a unique password-manager-generated passphrase (at least six random words).'
    Write-Host 'Save it independently of this Windows profile. Do not send it in chat.'
    Write-Host 'Do not leave the prompt blank: age would display a generated passphrase.'
    Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
    $identity = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $recovery ($base + '.age-key.dpapi'))), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    $zotero = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $recovery ($base + '.zotero-key.dpapi'))), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    if ($zotero.Length -ne 32) { throw 'Unexpected encryption-key length.' }
    $payload = [Text.Encoding]::UTF8.GetBytes((@{
        format = 'researcher-portable-recovery'; version = 1
        project = 'bqldjuamliwqbuzdgtil'; backup = $base
        ageIdentityBase64 = [Convert]::ToBase64String($identity)
        zoteroKeyBase64 = [Convert]::ToBase64String($zotero)
    } | ConvertTo-Json -Compress))
    $info = [Diagnostics.ProcessStartInfo]::new($age)
    $info.UseShellExecute = $false
    $info.RedirectStandardInput = $true
    foreach ($argument in @('-p', '-o', $output)) { $info.ArgumentList.Add($argument) }
    $child = [Diagnostics.Process]::Start($info)
    $child.StandardInput.BaseStream.Write($payload, 0, $payload.Length)
    $child.StandardInput.Close()
    $child.WaitForExit()
    if ($child.ExitCode -ne 0) { throw 'age encryption did not complete.' }
    $hash = (Get-FileHash -LiteralPath $output -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText($output + '.sha256', $hash + '  ' + [IO.Path]::GetFileName($output) + "`n")
    [IO.File]::WriteAllText($status, 'ENCRYPTED: independent restoration not yet verified.')
    Write-Host 'Encrypted recovery package created. Independent restoration is still required.'
} catch {
    # Do not print exception objects, input, key material, or process diagnostics.
    [IO.File]::WriteAllText($status, 'STOPPED: portable package creation did not complete.')
    Write-Host 'Stopped safely. Do not overwrite any partial output; report this status in chat.'
} finally {
    foreach ($bytes in @($identity, $zotero, $payload)) { if ($null -ne $bytes) { [Array]::Clear($bytes) } }
    if ($null -ne $child) { if (!$child.HasExited) { $child.Kill() }; $child.Dispose() }
    Remove-Variable identity,zotero,payload -ErrorAction SilentlyContinue
}
Read-Host 'Press Enter to close this window' | Out-Null
