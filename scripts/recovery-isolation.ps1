# Pure configuration checks shared by preflight and the interactive verifier.
function Assert-RecoveryIsolation([System.Collections.IDictionary]$Details) {
    $checks = [ordered]@{
        'running' = @($true, $Details.State.Running)
        'network mode' = @('none', $Details.HostConfig.NetworkMode)
        'published port bindings' = @(0, $Details.HostConfig.PortBindings.Count)
        'effective published ports' = @(0, $Details.NetworkSettings.Ports.Count)
        'host or volume mounts' = @(0, @($Details.Mounts).Count)
        'privileged mode' = @($false, $Details.HostConfig.Privileged)
        'host PID namespace' = @($false, ($Details.HostConfig.PidMode -eq 'host'))
        'host IPC namespace' = @($false, ($Details.HostConfig.IpcMode -eq 'host'))
        'Docker image' = @('supabase/postgres:17.11.0.019', $Details.Config.Image)
    }
    foreach ($entry in $checks.GetEnumerator()) {
        $expected, $actual = $entry.Value
        if ($null -eq $actual -or $actual -cne $expected) {
            throw "Isolation check '$($entry.Key)' failed: expected [$expected], actual [$actual]."
        }
    }
    foreach ($path in @('/scratch', '/tmp', '/var/lib/postgresql/data')) {
        if (!$Details.HostConfig.Tmpfs.Contains($path)) { throw "Isolation check tmpfs failed: expected [$path present], actual [absent]." }
    }
}

function Assert-LiveRecoveryIsolation([string]$Container) {
    $raw = docker inspect $Container
    if ($LASTEXITCODE -ne 0) { throw 'Isolation inspection failed: docker inspect was unsuccessful.' }
    $parsed = ConvertFrom-Json -InputObject ($raw -join "`n") -AsHashtable -NoEnumerate
    if ($parsed.Count -ne 1) { throw 'Isolation inspection failed: expected exactly one container.' }
    Assert-RecoveryIsolation $parsed[0]
    $mounts = docker exec $Container cat /proc/mounts
    if ($LASTEXITCODE -ne 0) { throw 'Cannot verify live memory-backed mounts.' }
    foreach ($path in @('/scratch', '/tmp', '/var/lib/postgresql/data')) {
        $found = @($mounts | Where-Object { $fields = $_ -split ' '; $fields[1] -ceq $path -and $fields[2] -ceq 'tmpfs' })
        if ($found.Count -ne 1) { throw "Live tmpfs check failed: expected [$path on tmpfs], actual [not verified]." }
    }
    $dataDir = docker exec $Container psql -X -qAt -U supabase_admin -d postgres -c 'show data_directory;'
    if ($LASTEXITCODE -ne 0 -or $dataDir -cne '/var/lib/postgresql/data') { throw 'PostgreSQL data-directory check failed: expected [/var/lib/postgresql/data], actual [not verified].' }
    $processes = docker top $Container -eo pid,comm
    if ($LASTEXITCODE -ne 0) { throw 'Cannot check for stale decryption processes.' }
    if (@($processes | Where-Object { ($_ -split '\s+')[-1] -eq 'age' }).Count -ne 0) { throw 'Passphrase prompt check failed: expected [0 existing age processes], actual [at least 1].' }
}
