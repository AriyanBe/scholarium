select n.nspname||'.'||c.relname as relation,
((xpath('/table/row/digest/text()',query_to_xml(format(
'select encode(extensions.digest(coalesce(string_agg(row_hash, %L order by row_hash),%L),%L),%L) as digest from (select encode(extensions.digest(to_jsonb(t)::text,%L),%L) as row_hash from %I.%I t) h',
'','','sha256','hex','sha256','hex',n.nspname,c.relname),true,false,'')))[1]::text) as digest
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind in ('r','p') and n.nspname in ('public','auth','storage','supabase_migrations') order by n.nspname,c.relname;
