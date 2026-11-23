// Populated-backup rehearsal only. Refuses any non-isolated container.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [container, reportPath] = process.argv.slice(2);
if (!/^researcher-independent-\d+$/.test(container ?? '') || !reportPath) throw Error('Explicit isolated target and evidence path required');
const run = (args, input) => execFileSync('docker', args, {input, encoding:'utf8', stdio:['pipe','pipe','pipe'], maxBuffer:16*1024*1024});
const sql = input => run(['exec','-i',container,'psql','-X','-qAt','-U','supabase_admin','-d','researcher_independent_verify','-v','ON_ERROR_STOP=1'],input).trim();
let stage='isolation';
try {
 const [info]=JSON.parse(run(['inspect',container]));
 if(info.HostConfig.NetworkMode!=='none'||Object.keys(info.HostConfig.PortBindings??{}).length||info.Mounts.length) throw Error('Isolation mismatch');
 const tables=JSON.parse(sql(`select json_agg(t) from (select table_name,array_agg(column_name order by ordinal_position) as columns from information_schema.columns where table_schema='public' group by table_name order by table_name) t;`));
 const fingerprint = table => {
  const columns=table.columns.filter(c=>!(['reading_progress','user_preferences'].includes(table.table_name)&&['updated_at','revision'].includes(c)));
  for(const name of [table.table_name,...columns]) if(!/^[a-z_][a-z0-9_]*$/.test(name))throw Error('Unexpected identifier');
  return sql(`select count(*)||':'||encode(extensions.digest(coalesce(string_agg(h,'' order by h),''),'sha256'),'hex') from (select encode(extensions.digest(to_jsonb(t)::text,'sha256'),'hex') h from (select ${columns.map(c=>'"'+c+'"').join(',')} from public."${table.table_name}") t) hashes;`);
 };
 const before=new Map(tables.map(t=>[t.table_name,fingerprint(t)]));
 const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')&&f.split('_')[0]>'202611160002').sort();
 if(files.length!==8)throw Error('Expected exactly eight pending migrations');
 const hashes=files.map(file=>({file,sha256:createHash('sha256').update(readFileSync('supabase/migrations/'+file)).digest('hex')}));
 stage='eight migrations';
 sql('begin; set local lock_timeout=\'10s\';\n'+files.map(f=>readFileSync('supabase/migrations/'+f,'utf8')).join('\n')+'\ncommit;');
 stage='existing data preservation';
 for(const table of tables)if(before.get(table.table_name)!==fingerprint(table))throw Error('Existing data mismatch');
 const checks=JSON.parse(sql(`select json_build_object('publicTables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'),'missingRLS',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','researcher_private') and c.relkind='r' and not c.relrowsecurity),'onboardingBackfilled',(select count(*) from researcher_private.profile_onboarding),'invalidIndexes',(select count(*) from pg_index where not indisvalid));`));
 if(checks.missingRLS||checks.invalidIndexes)throw Error('Schema security check failed');
 const report={result:'PASS',target:container,at:new Date().toISOString(),migrations:hashes,preservedExistingTables:tables.length,allowedBackfillChanges:'New columns/defaults and updated_at/revision on reading_progress and user_preferences only',checks};
 writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(report));
} catch { console.error('Populated migration rehearsal FAILED at '+stage+'; private diagnostics suppressed.'); process.exitCode=1; }
