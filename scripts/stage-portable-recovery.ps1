# Stage ciphertext and public tools only. Does not read recovery keys or contact Supabase.
param([Parameter(Mandatory)][ValidatePattern('^researcher-independent-[0-9]+$')][string]$Container)
$ErrorActionPreference = 'Stop'
function Copy-ToScratch([string]$source, [string]$destination) {
    $info = [Diagnostics.ProcessStartInfo]::new('docker.exe')
    $info.UseShellExecute = $false
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    foreach ($argument in @('exec', '-i', $container, 'sh', '-c', 'umask 077; cat > "$1"', 'stage', $destination)) { $info.ArgumentList.Add($argument) }
    $child = [Diagnostics.Process]::Start($info)
    $stream = [IO.File]::OpenRead($source)
    try {
        $stream.CopyTo($child.StandardInput.BaseStream)
        $child.StandardInput.Close()
        $child.WaitForExit()
        if ($child.ExitCode -ne 0) { throw 'Staging transport failed.' }
    } finally { $stream.Dispose(); $child.Dispose() }
}
$details = docker inspect $container | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $details.HostConfig.NetworkMode -ne 'none' -or @($details.Mounts | Where-Object { $_.Type -eq 'bind' }).Count -gt 0) { throw 'Unsafe container.' }
if ($details.State.Status -ne 'running') {
    docker start $container | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Container start failed.' }
}
docker exec $container mkdir -p /scratch/cipher
if ($LASTEXITCODE -ne 0) { throw 'Scratch preparation failed.' }
$backup = Join-Path $env:LOCALAPPDATA 'Researcher\Backups\development-20261117T021906Z'
foreach ($name in @('database.dump.age', 'database-manifest.json.age', 'storage-manifest.json.age', 'storage-object-1.age', 'storage-object-2.age', 'SHA256SUMS.txt')) { Copy-ToScratch (Join-Path $backup $name) ('/scratch/cipher/' + $name) }
Copy-ToScratch (Join-Path $env:LOCALAPPDATA 'Researcher\RecoveryKeys\development-20261117T021906Z.portable.age') '/scratch/portable.age'
docker exec $container /usr/local/bin/age --version
if ($LASTEXITCODE -ne 0) { throw 'Recovery binary unavailable.' }
Write-Output 'Encrypted artifacts staged; ready for independent passphrase prompt.'
