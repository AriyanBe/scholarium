# Interactive, independent Linux recovery. No DPAPI access in this script or verifier.
param([Parameter(Mandatory)][ValidatePattern('^researcher-independent-[0-9]+$')][string]$Container)
$ErrorActionPreference = 'Stop'
Set-PSDebug -Off
. (Join-Path $PSScriptRoot 'recovery-isolation.ps1')
$mutex = [Threading.Mutex]::new($false, 'Global\ResearcherIndependentRecovery')
$locked = $false
try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
if (!$locked) { $mutex.Dispose(); Write-Host 'Another recovery session owns the prompt. This attempt will not run or stop its container.'; exit 1 }
$recovery = Join-Path $env:LOCALAPPDATA 'Researcher\RecoveryKeys'
$base = 'development-20261117T021906Z'
$report = Join-Path $recovery ($base + '.independent-verification.txt')
$stage = 'container isolation checks'
$failed = $false
$decryptionExitCode = $null
try {
    if (Test-Path -LiteralPath $report) { throw 'Do not overwrite existing evidence.' }
    Assert-LiveRecoveryIsolation $container
    Write-Host ('Isolation PASSED. Active recovery container: ' + $container)
    Write-Host 'Independent Linux recovery: enter your saved portable-package passphrase.'
    Write-Host 'No Windows profile or DPAPI key is available inside this container.'
    $stage = 'Linux passphrase decryption'
    & docker exec -it $container sh -c 'umask 077; /usr/local/bin/age -d -o /scratch/recovery.json /scratch/portable.age'
    $decryptionExitCode = $LASTEXITCODE
    if ($LASTEXITCODE -ne 0) { throw 'Portable decryption failed.' }
    $stage = 'offline restoration checks'
    $result = & docker exec $container /usr/local/bin/recovery-check
    if ($LASTEXITCODE -ne 0) { $result | ForEach-Object { Write-Host $_ }; throw 'Independent verification failed.' }
    if ($result -notcontains 'INDEPENDENT RECOVERY PASSED. Auth sign-in and Storage service API tests remain unverified.') { throw 'Missing verification result.' }
    $cipher = Join-Path $recovery ($base + '.portable.age')
    $hash = (Get-FileHash -LiteralPath $cipher -Algorithm SHA256).Hash.ToLowerInvariant()
    $lines = @('Scholarium independent recovery evidence', ('UTC: ' + [DateTime]::UtcNow.ToString('o')), ('Portable package SHA-256: ' + $hash), 'Isolation: Linux; network none; no published ports; no host bind mounts; PostgreSQL data and scratch in tmpfs.') + $result
    [IO.File]::WriteAllLines($report, [string[]]$lines)
    $result | ForEach-Object { Write-Host $_ }
} catch {
    $failed = $true
    # Never print exception objects or private record values.
    Write-Host ('STOPPED at ' + $stage + ': independent recovery did not pass. No success report was written.')
    if ($stage -eq 'container isolation checks') { Write-Host $_.Exception.Message }
    $failure = @("Recovery attempt: $container", "Stage: $stage")
    if ($null -ne $decryptionExitCode) { $failure += "Decryption exit code: $decryptionExitCode"; Write-Host "Decryption exit code: $decryptionExitCode" }
    if ($stage -eq 'container isolation checks') { $failure += $_.Exception.Message }
    if ($stage -eq 'offline restoration checks') { $failure += $result }
    [IO.File]::WriteAllLines((Join-Path $recovery ($container + '.failure.txt')), [string[]]$failure)
} finally {
    & docker stop -t 10 $container | Out-Null
    Write-Host 'Isolated container stopped; memory-backed plaintext is no longer retained.'
    $mutex.ReleaseMutex(); $mutex.Dispose()
}
if ($failed) { Read-Host 'The error remains above. Report only the error text in chat (never your passphrase). Press Enter when finished' | Out-Null }
