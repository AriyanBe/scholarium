param([Parameter(Mandatory)][string]$Backup,[Parameter(Mandatory)][string]$Container)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'release-common.ps1')
$root=Join-Path $env:LOCALAPPDATA 'Researcher'
$age=Join-Path $root 'BackupTools\age-1.3.2\age\age.exe'
try {
 $headers=@{Authorization='Bearer '+[ResearcherReleaseCredential]::Read()}
 $query=Get-Content (Join-Path $PSScriptRoot 'release-fingerprints.sql') -Raw
 $publicQuery=$query.Replace("('public','auth','storage','supabase_migrations')","('public')").Replace('to_jsonb(t)::text',"(to_jsonb(t)-ARRAY[''updated_at'',''revision'',''notifications_since''])::text")
 $remote=Remote-Read $publicQuery
 $localQuery='select json_agg(r) from ('+$publicQuery.Trim().TrimEnd(';')+') r;'
 $local=(Capture 'docker.exe' @('exec','-i',$Container,'psql','-X','-qAt','-U','supabase_admin','-d','researcher_independent_verify','-v','ON_ERROR_STOP=1') $localQuery)|ConvertFrom-Json
 if($remote.Count -ne 39 -or $local.Count -ne 39){throw 'Unexpected application table count'}
 foreach($row in $remote){$expected=@($local|Where-Object {$_.relation -eq $row.relation});if($expected.Count -ne 1 -or $expected[0].digest -cne $row.digest){throw 'Application record mismatch'}}
 Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
 $key=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $root 'RecoveryKeys\development-20261117T021906Z.age-key.dpapi')),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $manifest=(Capture $age @('-d','-i','-',(Join-Path $Backup 'database-manifest.json.age')) ([Text.Encoding]::UTF8.GetString($key)))|ConvertFrom-Json
 $remoteAll=Remote-Read $query
 $protected=@($manifest.fingerprints|Where-Object {$_.relation -match '^(auth|storage)\.'})
 foreach($row in $protected){$found=@($remoteAll|Where-Object {$_.relation -eq $row.relation});if($found.Count -ne 1 -or $found[0].digest -cne $row.digest){throw 'Auth or Storage record mismatch'}}
 $result='PASS: all 39 migrated application tables match the populated rehearsal, excluding only revision/update and notification-start timestamps; all '+$protected.Count+' Auth/Storage tables match the fresh backup exactly.'
 [IO.File]::WriteAllText((Join-Path $Backup 'POST-MIGRATION-VERIFICATION.txt'),$result+"`n"+[DateTime]::UtcNow.ToString('o'))
 $result
} catch {Write-Output 'POST-MIGRATION CONTENT VERIFICATION FAILED; no automatic restoration.';exit 1}
finally {if($key){[Array]::Clear($key)};Remove-Variable headers,manifest,local,remote,remoteAll -ErrorAction SilentlyContinue}
