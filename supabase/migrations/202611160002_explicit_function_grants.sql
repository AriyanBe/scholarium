-- Supabase can grant anon EXECUTE through owner default privileges separately
-- from PostgreSQL PUBLIC. Revoke both on private application RPCs.
revoke execute on function public.unblocked(uuid,uuid),
 public.connected(uuid,uuid), public.accept_connection(uuid),
 public.send_message(uuid,text,text),
 public.send_research_message(uuid,text,jsonb),
 public.save_library_item(jsonb,integer,text,text[],text)
from public, anon, service_role;
