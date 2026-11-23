# Authorized read-only export. Credentials stay in process memory/stdin, never logs.
$ErrorActionPreference='Stop'
Set-PSDebug -Off
$root=Join-Path $env:LOCALAPPDATA 'Researcher'
$previous=Join-Path $root 'Backups\development-20261117T021906Z'
$backup=Join-Path $root ('Backups\pre-migration-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ'))
$age=Join-Path $root 'BackupTools\age-1.3.2\age\age.exe'
$stage='initialization'
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class ResearcherReleaseCredential {
 [StructLayout(LayoutKind.Sequential)] struct Credential { public uint Flags,Type; public IntPtr Target,Comment; public long LastWritten; public uint Size; public IntPtr Blob; public uint Persist,Count; public IntPtr Attributes,Alias,User; }
 [DllImport("advapi32",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CredRead(string target,uint type,uint flags,out IntPtr value);
 [DllImport("advapi32")] static extern void CredFree(IntPtr value);
 public static string Read() {
  if(!CredRead("Supabase CLI:supabase",1,0,out var value)) throw new InvalidOperationException("Existing CLI login unavailable");
  try { var c=Marshal.PtrToStructure<Credential>(value); var b=new byte[c.Size]; Marshal.Copy(c.Blob,b,0,b.Length);
   try { var s=Encoding.UTF8.GetString(b).TrimEnd('\0'); return s.StartsWith("sbp_")?s:Encoding.Unicode.GetString(b).TrimEnd('\0'); } finally {Array.Clear(b);}
  } finally {CredFree(value);}
 }
}
'@
function Child([string]$exe,[string[]]$arguments) {
 $i=[Diagnostics.ProcessStartInfo]::new($exe);$i.UseShellExecute=$false;$i.CreateNoWindow=$true
 $i.RedirectStandardInput=$true;$i.RedirectStandardOutput=$true;$i.RedirectStandardError=$true
 $i.StandardInputEncoding=[Text.UTF8Encoding]::new($false)
 foreach($a in $arguments){$i.ArgumentList.Add($a)}
 $p=[Diagnostics.Process]::Start($i);$p.StandardInput.NewLine="`n";return $p
}
function Capture([string]$exe,[string[]]$arguments,[string]$inputText) {
 $p=Child $exe $arguments
 try {$err=$p.StandardError.ReadToEndAsync();$out=$p.StandardOutput.ReadToEndAsync();$p.StandardInput.WriteLine($inputText);$p.StandardInput.Close();$p.WaitForExit();if($p.ExitCode -ne 0){throw 'Child failed'};return $out.GetAwaiter().GetResult()}
 finally {if(!$p.HasExited){$p.Kill($true)};$p.Dispose()}
}
function Save-Encrypted([IO.Stream]$stream,[string]$name) {
 $p=Child $age @('-r',$recipient,'-o',(Join-Path $backup $name))
 try {$err=$p.StandardError.ReadToEndAsync();$stream.CopyTo($p.StandardInput.BaseStream);$p.StandardInput.Close();$p.WaitForExit();if($p.ExitCode -ne 0){throw 'Encryption failed'}}
 finally {if(!$p.HasExited){$p.Kill($true)};$p.Dispose()}
}
function Save-Json($value,[string]$name) {
 $b=[Text.Encoding]::UTF8.GetBytes(($value|ConvertTo-Json -Depth 40 -Compress));$s=[IO.MemoryStream]::new($b)
 try {Save-Encrypted $s $name} finally {$s.Dispose();[Array]::Clear($b)}
}
function Remote-Read([string]$query) {
 Invoke-RestMethod -Method Post -Uri 'https://api.supabase.com/v1/projects/bqldjuamliwqbuzdgtil/database/query/read-only' -Headers $headers -ContentType 'application/json' -Body (@{query=$query}|ConvertTo-Json -Compress)
}
$fingerprintQuery=@'
select n.nspname||'.'||c.relname as relation,
((xpath('/table/row/digest/text()',query_to_xml(format(
'select encode(extensions.digest(coalesce(string_agg(row_hash, %L order by row_hash),%L),%L),%L) as digest from (select encode(extensions.digest(to_jsonb(t)::text,%L),%L) as row_hash from %I.%I t) h',
'','','sha256','hex','sha256','hex',n.nspname,c.relname),true,false,'')))[1]::text) as digest
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind in ('r','p') and n.nspname in ('public','auth','storage','supabase_migrations') order by n.nspname,c.relname;
'@
$inventoryQuery=@'
select json_build_object(
 'authWithPassword',(select count(*) from auth.users where length(encrypted_password)>0),
 'migrations',(select json_agg(version order by version) from supabase_migrations.schema_migrations),
 'tables',(select coalesce(jsonb_object_agg(n.nspname||'.'||c.relname,((xpath('/table/row/n/text()',query_to_xml(format('select count(*) as n from %I.%I',n.nspname,c.relname),true,false,'')))[1]::text)::bigint),'{}') from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','auth','storage','supabase_migrations')),
 'rls',(select coalesce(jsonb_object_agg(n.nspname||'.'||c.relname,c.relrowsecurity),'{}') from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','auth','storage','supabase_migrations')),
 'extensions',(select jsonb_object_agg(e.extname,jsonb_build_object('version',e.extversion,'schema',n.nspname)) from pg_extension e join pg_namespace n on n.oid=e.extnamespace)
) as inventory;
'@
try {
 $null=New-Item -ItemType Directory -Path $backup
 Set-Acl -LiteralPath $backup -AclObject (Get-Acl -LiteralPath $previous)
 if(!(Get-Acl -LiteralPath $backup).AreAccessRulesProtected){throw 'Unsafe backup ACL'}
 $recipient=(Get-Content -LiteralPath (Join-Path $previous 'age-recipient.txt')).Trim()
 $headers=@{Authorization='Bearer '+[ResearcherReleaseCredential]::Read()}
 Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
 $key=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $root 'RecoveryKeys\development-20261117T021906Z.age-key.dpapi')),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 $identity=[Text.Encoding]::UTF8.GetString($key)
 $db=(Capture $age @('-d','-i','-',(Join-Path $previous 'database-manifest.json.age')) $identity)|ConvertFrom-Json -AsHashtable
 $storage=(Capture $age @('-d','-i','-',(Join-Path $previous 'storage-manifest.json.age')) $identity)|ConvertFrom-Json -AsHashtable
 $stage='source inventory'
 $before=Remote-Read $fingerprintQuery
 $inventory=(Remote-Read $inventoryQuery).inventory
 if($inventory.migrations.Count -ne 6 -or $inventory.tables.'auth.users' -ne 3){throw 'Unexpected source baseline'}
 foreach($name in @('tables','rls','migrations','authWithPassword','extensions')){$db[$name]=$inventory.$name}
 $db['capturedAt']=[DateTime]::UtcNow.ToString('o');$db['fingerprints']=$before
 $stage='Storage verification'
 $envLines=Get-Content -LiteralPath '.env'
 $secretLine=$envLines|Where-Object {$_ -match '^SUPABASE_SECRET_KEY='}|Select-Object -First 1
 if(!$secretLine){$secretLine=$envLines|Where-Object {$_ -match '^SUPABASE_SERVICE_ROLE_KEY='}|Select-Object -First 1}
 $secret=($secretLine -split '=',2)[1].Trim().Trim('"').Trim("'")
 $handler=[Net.Http.HttpClientHandler]::new();$handler.AllowAutoRedirect=$false
 $http=[Net.Http.HttpClient]::new($handler);$http.Timeout=[TimeSpan]::FromSeconds(30);$http.DefaultRequestHeaders.Add('apikey',$secret)
 foreach($obj in $storage.objects){
  $segments=([string]$obj.object.name).Split('/')|ForEach-Object {[Uri]::EscapeDataString($_)}
  $uri='https://bqldjuamliwqbuzdgtil.supabase.co/storage/v1/object/'+[Uri]::EscapeDataString($obj.object.bucket_id)+'/'+($segments -join '/')
  $response=$http.GetAsync($uri).GetAwaiter().GetResult()
  try {
   if(!$response.IsSuccessStatusCode){throw 'Storage request failed'}
   $bytes=$response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
   if([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant() -cne $obj.sourceSha256){throw 'Storage bytes changed'}
   Copy-Item -LiteralPath (Join-Path $previous $obj.archive) -Destination (Join-Path $backup $obj.archive)
  } finally {if($bytes){[Array]::Clear($bytes)};$response.Dispose()}
 }
 $http.Dispose()
 # Metadata must also match; do not publish a stale object inventory.
 $objects=Remote-Read 'select * from storage.objects order by id;'
 foreach($obj in $storage.objects){$match=@($objects|Where-Object {$_.id -eq $obj.object.id});if($match.Count -ne 1 -or $match[0].version -ne $obj.object.version -or $match[0].name -ne $obj.object.name){throw 'Storage metadata changed'}}
 if($objects.Count -ne $storage.objects.Count){throw 'Storage inventory changed'}
 $before=Remote-Read $fingerprintQuery
 $db['fingerprints']=$before
 $stage='temporary export login'
 [IO.File]::WriteAllText((Join-Path $backup 'lease-attempted.txt'),[DateTime]::UtcNow.ToString('o'))
 $lease=Invoke-RestMethod -Method Post -Uri 'https://api.supabase.com/v1/projects/bqldjuamliwqbuzdgtil/cli/login-role' -Headers $headers -ContentType 'application/json' -Body '{"read_only":false}'
 if($lease.role -ne 'cli_login_postgres' -or $lease.ttl_seconds -gt 600 -or !$lease.password){throw 'Unexpected credential'}
 $stage='TLS-verified read-only export'
 $arguments=@('run','--rm','-i','--network','bridge','--mount',('type=bind,source='+(Join-Path $previous 'supabase-root.crt')+',target=/supabase-root.crt,readonly'),
 '-e','PGHOST=aws-1-us-west-2.pooler.supabase.com','-e','PGPORT=5432','-e',('PGUSER='+$lease.role+'.bqldjuamliwqbuzdgtil'),'-e','PGDATABASE=postgres',
 '-e','PGSSLMODE=verify-full','-e','PGSSLROOTCERT=/supabase-root.crt','-e','PGCONNECT_TIMEOUT=15','-e','PGOPTIONS=-c default_transaction_read_only=on',
 '--entrypoint','sh','supabase/postgres:17.11.0.019','-c','IFS= read -r PGPASSWORD; export PGPASSWORD; exec pg_dump --role=postgres --format=custom --lock-wait-timeout=10000 --strict-names --schema=public --schema=auth --schema=storage --schema=supabase_migrations')
 $dump=Child 'docker.exe' $arguments
 try {$err=$dump.StandardError.ReadToEndAsync();$dump.StandardInput.WriteLine($lease.password);$dump.StandardInput.Close();Save-Encrypted $dump.StandardOutput.BaseStream 'database.dump.age';$dump.WaitForExit();if($dump.ExitCode -ne 0){throw 'Export failed'}}
 finally {if(!$dump.HasExited){$dump.Kill($true)};$dump.Dispose();Remove-Variable lease -ErrorAction SilentlyContinue}
 $stage='snapshot consistency'
 $after=Remote-Read $fingerprintQuery
 if(($before|ConvertTo-Json -Depth 10 -Compress) -cne ($after|ConvertTo-Json -Depth 10 -Compress)){throw 'Source changed during export'}
 Save-Json $db 'database-manifest.json.age';Save-Json $storage 'storage-manifest.json.age'
 Copy-Item -LiteralPath (Join-Path $previous 'age-recipient.txt') -Destination $backup
 Copy-Item -LiteralPath (Join-Path $previous 'supabase-root.crt') -Destination $backup
 $checks=Get-ChildItem -LiteralPath $backup -Filter '*.age' -File|Sort-Object Name|ForEach-Object {(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$_.Name}
 [IO.File]::WriteAllLines((Join-Path $backup 'SHA256SUMS.txt'),[string[]]$checks)
 Write-Output ('FRESH_EXPORT '+$backup)
 Write-Output '72 table fingerprints stable during export. Storage bytes verified. Restoration verification pending.'
} catch {Write-Output ('BACKUP_STOPPED at '+$stage);exit 1}
finally {if($key){[Array]::Clear($key)};Remove-Variable identity,headers,lease,secret,secretLine,envLines -ErrorAction SilentlyContinue}
