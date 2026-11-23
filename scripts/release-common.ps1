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
