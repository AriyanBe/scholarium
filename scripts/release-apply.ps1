param([Parameter(Mandatory)][string]$Backup,[switch]$Apply)
$ErrorActionPreference='Stop'
Set-PSDebug -Off
. (Join-Path $PSScriptRoot 'release-common.ps1')
$root=Join-Path $env:LOCALAPPDATA 'Researcher'
$age=Join-Path $root 'BackupTools\age-1.3.2\age\age.exe'
$stage='backup evidence'
try {
 $proof=Get-Content -LiteralPath (Join-Path $Backup 'VERIFICATION.txt') -Raw
 if($proof -notmatch 'FRESH BACKUP RESTORATION PASSED' -or $proof -notmatch 'full-table SHA-256 fingerprints match'){throw 'Missing backup proof'}
 foreach($line in Get-Content -LiteralPath (Join-Path $Backup 'SHA256SUMS.txt')){
  if($line -notmatch '^([a-f0-9]{64})  ([a-z0-9.-]+\.age)$'){throw 'Invalid checksum manifest'}
  if((Get-FileHash -LiteralPath (Join-Path $Backup $Matches[2]) -Algorithm SHA256).Hash -ine $Matches[1]){throw 'Backup checksum mismatch'}
 }
 $portable=Join-Path $root 'RecoveryKeys\development-20261117T021906Z.portable.age'
 if((Get-FileHash -LiteralPath $portable -Algorithm SHA256).Hash -ine 'c2f3f481b72e135fa7adcff19adc82b5189109affec92811e142e8afb4b4d1d1'){throw 'Recovery package mismatch'}
 $rehearsal=Get-Content -LiteralPath (Join-Path $Backup 'MIGRATION-REHEARSAL.json') -Raw | ConvertFrom-Json
 if($rehearsal.result -ne 'PASS' -or $rehearsal.migrations.Count -ne 8 -or $rehearsal.preservedExistingTables -ne 34){throw 'Missing populated migration rehearsal'}
 $stage='migration checksum verification'
 $pending=@(Get-ChildItem supabase/migrations -Filter '*.sql' | Where-Object {$_.Name.Split('_')[0] -gt '202611160002'})
 if($pending.Count -ne 8){throw 'Unexpected pending migration set'}
 foreach($entry in $rehearsal.migrations){if((Get-FileHash -LiteralPath (Join-Path 'supabase/migrations' $entry.file) -Algorithm SHA256).Hash -ine $entry.sha256){throw 'Migration changed after rehearsal'}}
 $stage='live backup freshness'
 $headers=@{Authorization='Bearer '+[ResearcherReleaseCredential]::Read()}
 Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
 $key=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $root 'RecoveryKeys\development-20261117T021906Z.age-key.dpapi')),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $manifest=(Capture $age @('-d','-i','-',(Join-Path $Backup 'database-manifest.json.age')) ([Text.Encoding]::UTF8.GetString($key))) | ConvertFrom-Json
 $current=Remote-Read (Get-Content (Join-Path $PSScriptRoot 'release-fingerprints.sql') -Raw)
 $differences=@()
 foreach($row in $current){$expected=@($manifest.fingerprints|Where-Object {$_.relation -eq $row.relation});if($expected.Count -ne 1 -or $expected[0].digest -cne $row.digest){$differences+=$row.relation}}
 if($differences.Count -or $current.Count -ne 72){Write-Output ('Changed tables: '+($differences -join ', '));throw 'Backup stale'}
 Write-Output 'PASS: fresh backup, portable recovery package, eight rehearsed file checksums, and all 72 live content fingerprints.'
 if($Apply){
  $stage='authorized hosted migration'
  & 'C:\Users\ariya\AppData\Local\npm-cache\_npx\aa8e5c70f9d8d161\node_modules\@supabase\cli-windows-x64\bin\supabase.exe' db push --remote=bqldjuamliwqbuzdgtil --skip-vault --yes
  if($LASTEXITCODE -ne 0){throw 'Migration command failed; no automatic restore or retry'}
  [IO.File]::WriteAllText((Join-Path $Backup 'MIGRATION-APPLIED.txt'),'CLI apply succeeded at '+[DateTime]::UtcNow.ToString('o')+'; post-migration verification still required.')
 }
} catch {Write-Output ('RELEASE_STOPPED at '+$stage);exit 1}
finally {if($key){[Array]::Clear($key)};Remove-Variable headers,manifest,current -ErrorAction SilentlyContinue}
