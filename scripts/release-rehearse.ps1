param([Parameter(Mandatory)][string]$Backup)
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'Researcher'
$container='researcher-independent-'+[DateTime]::UtcNow.ToString('yyyyMMddHHmmss')
$tool=Join-Path $root 'BackupTools\recovery-check-linux'
$env:GOOS='linux';$env:GOARCH='amd64';$env:CGO_ENABLED='0'
go build -trimpath -o $tool scripts/recovery-check/main.go
if($LASTEXITCODE -ne 0){throw 'Build failed'}
docker run -d --name $container --network none --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev --tmpfs /tmp:rw,nosuid,nodev --tmpfs /scratch:rw,nosuid,nodev -e POSTGRES_PASSWORD=isolated-rehearsal-only supabase/postgres:17.11.0.019 | Out-Null
if($LASTEXITCODE -ne 0){throw 'Container start failed'}
function Send-Stream([IO.Stream]$stream,[string]$destination) {
 $i=[Diagnostics.ProcessStartInfo]::new('docker.exe');$i.UseShellExecute=$false;$i.RedirectStandardInput=$true;$i.RedirectStandardOutput=$true;$i.RedirectStandardError=$true
 foreach($a in @('exec','-i',$container,'sh','-c','umask 077; cat > "$1"','transfer',$destination)){$i.ArgumentList.Add($a)}
 $p=[Diagnostics.Process]::Start($i)
 try {$stream.CopyTo($p.StandardInput.BaseStream);$p.StandardInput.Close();$p.WaitForExit();if($p.ExitCode -ne 0){throw 'Transfer failed'}}finally{$p.Dispose()}
}
function Send-File([string]$path,[string]$destination){$s=[IO.File]::OpenRead($path);try{Send-Stream $s $destination}finally{$s.Dispose()}}
$passed=$false
try {
 docker cp $tool "${container}:/usr/local/bin/recovery-check"
 if($LASTEXITCODE -ne 0){throw 'Tool staging failed'}
 docker cp (Join-Path $root 'BackupTools\age-linux-1.3.2\age\age') "${container}:/usr/local/bin/age"
 if($LASTEXITCODE -ne 0){throw 'Tool staging failed'}
 docker exec $container chmod 700 /usr/local/bin/recovery-check /usr/local/bin/age
 for($i=0;$i -lt 15;$i++){docker exec $container pg_isready -U supabase_admin | Out-Null;if($LASTEXITCODE -eq 0){break};Start-Sleep -Seconds 1}
 . (Join-Path $PSScriptRoot 'recovery-isolation.ps1')
 Assert-LiveRecoveryIsolation $container
 docker exec $container mkdir -p /scratch/cipher
 foreach($name in @('database.dump.age','database-manifest.json.age','storage-manifest.json.age','storage-object-1.age','storage-object-2.age','SHA256SUMS.txt')){Send-File (Join-Path $Backup $name) ('/scratch/cipher/'+$name)}
 Send-File (Join-Path $PSScriptRoot 'release-fingerprints.sql') '/scratch/fingerprints.sql'
 # Reuse keys already proven independently recoverable from the portable package.
 # This automated repeat uses local escrow; it is not a new passphrase recovery test.
 Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
 $base=Join-Path $root 'RecoveryKeys\development-20261117T021906Z'
 $identity=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($base+'.age-key.dpapi'),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $zotero=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($base+'.zotero-key.dpapi'),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $payload=[Text.Encoding]::UTF8.GetBytes((@{format='researcher-portable-recovery';version=1;project='bqldjuamliwqbuzdgtil';backup='development-20261117T021906Z';ageIdentityBase64=[Convert]::ToBase64String($identity);zoteroKeyBase64=[Convert]::ToBase64String($zotero)}|ConvertTo-Json -Compress))
 $s=[IO.MemoryStream]::new($payload);try{Send-Stream $s '/scratch/recovery.json'}finally{$s.Dispose()}
 $result=docker exec $container /usr/local/bin/recovery-check
 if($LASTEXITCODE -ne 0){$result;throw 'Fresh restore failed'}
 $result=$result | Where-Object {$_ -notmatch 'portable package decrypted|INDEPENDENT RECOVERY PASSED'}
 $result+='FRESH BACKUP RESTORATION PASSED using the keys previously verified through independent portable recovery.'
 [IO.File]::WriteAllLines((Join-Path $Backup 'VERIFICATION.txt'),[string[]]$result)
 $result
 Write-Output ('REHEARSAL_CONTAINER '+$container)
 $passed=$true
} finally {
 foreach($bytes in @($identity,$zotero,$payload)){if($bytes){[Array]::Clear($bytes)}}
 if(!$passed){docker stop -t 10 $container | Out-Null}
}
