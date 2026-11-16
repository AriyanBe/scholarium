from pathlib import Path

sql = '''-- Researcher initial schema. auth.users is the permanent identity.
create extension if not exists pgcrypto;
create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 display_name text not null default '' check(length(display_name)<=120), bio text not null default '' check(length(bio)<=4000),
 institution text, position text, orcid text, website text,
 visibility text not null default 'private' check(visibility in ('private','connections','discoverable')),
 created_at timestamptz not null default now()
);
create table public.user_preferences (
 user_id uuid primary key references auth.users on delete cascade,
 interests text[] not null default '{}', journals text[] not null default '{}',
 behavioral boolean not null default false, history_enabled boolean not null default false,
 notifications_enabled boolean not null default false, quiet_start time default '21:00', quiet_end time default '08:00', timezone text not null default 'UTC',
 updated_at timestamptz not null default now()
);
create table public.institutions (id uuid primary key default gen_random_uuid(), name text not null, domains text[] default '{}', method text not null check(method in ('browser','oidc','saml','proxy')), access_url text not null check(access_url like 'https://%'), enabled boolean not null default false);
create table public.journals (id uuid primary key default gen_random_uuid(), title text not null, issn text unique, publisher text, disciplines text[] default '{}', description text, url text);
create table public.authors (id uuid primary key default gen_random_uuid(), name text not null, orcid text unique);
create table public.papers (id text primary key, metadata jsonb not null, title text not null, doi text unique, pmid text unique, published date, updated_at timestamptz not null default now());
create index papers_search on public.papers using gin(to_tsvector('english',title));
create index papers_published on public.papers(published desc);
create table public.paper_authors (paper_id text references public.papers on delete cascade, author_id uuid references public.authors on delete cascade, ordinal integer, primary key(paper_id,author_id));
create table public.paper_sources (id uuid primary key default gen_random_uuid(), paper_id text not null references public.papers on delete cascade, provider text not null, external_id text not null, payload jsonb not null, retrieved_at timestamptz not null default now(), unique(provider,external_id));
create table public.paper_identifiers (scheme text not null, value text not null, paper_id text not null references public.papers on delete cascade, primary key(scheme,value));
create table public.paper_access_links (id uuid primary key default gen_random_uuid(), paper_id text not null references public.papers on delete cascade, url text not null check(url like 'https://%'), kind text not null, license text, checked_at timestamptz);
create table public.research_topics (id uuid primary key default gen_random_uuid(), name text unique not null);
create table public.paper_topics (paper_id text references public.papers on delete cascade, topic_id uuid references public.research_topics on delete cascade, primary key(paper_id,topic_id));
'''

owned = {
 'institutional_connections': "institution_id uuid not null references public.institutions, verified_at timestamptz, entitlement text not null default 'unverified' check(entitlement='unverified'), unique(user_id,institution_id)",
 'journal_follows': 'journal_id uuid not null references public.journals on delete cascade, unique(user_id,journal_id)',
 'author_follows': 'author_id uuid not null references public.authors on delete cascade, unique(user_id,author_id)',
 'saved_papers': "paper_id text not null, metadata jsonb not null, status text not null default 'to_read' check(status in ('to_read','reading','finished','archived')), favorite boolean not null default false, tags text[] not null default '{}', note text not null default '' check(length(note)<=100000), unique(user_id,paper_id)",
 'collections': "name text not null check(length(name) between 1 and 200), parent_id uuid, unique(id,user_id)",
 'collection_items': 'collection_id uuid not null, saved_paper_id uuid not null, unique(collection_id,saved_paper_id)',
 'annotations': "paper_id text not null, page integer not null check(page>=0), kind text not null check(kind in ('highlight','underline','note','bookmark')), bounds jsonb, text text not null default '', revision integer not null default 1",
 'reading_progress': 'paper_id text not null, page integer not null default 0 check(page>=0), fraction numeric not null default 0 check(fraction between 0 and 1), unique(user_id,paper_id)',
 'saved_searches': 'name text not null, query jsonb not null',
 'notifications': 'kind text not null, payload jsonb not null, read_at timestamptz',
 'external_integrations': 'provider text not null, external_user_id text not null, ciphertext text not null, unique(user_id,provider)',
 'sync_jobs': "provider text not null, cursor text, status text not null default 'pending', error_code text",
 'audit_events': 'action text not null, metadata jsonb not null default \'{}\'',
 'blocks': 'blocked_id uuid not null references auth.users on delete cascade, check(user_id<>blocked_id), unique(user_id,blocked_id)',
 'reports': 'reported_id uuid not null references auth.users on delete cascade, reason text not null check(length(reason) between 1 and 2000)',
}
for name,fields in owned.items():
 sql+=f'create table public.{name} (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, {fields}, created_at timestamptz not null default now(), updated_at timestamptz not null default now());\n'
 sql+=f'create index {name}_owner on public.{name}(user_id);\n'
sql+='''
alter table public.saved_papers add unique(id,user_id);
alter table public.collections add foreign key(parent_id,user_id) references public.collections(id,user_id) on delete cascade;
alter table public.collection_items add foreign key(collection_id,user_id) references public.collections(id,user_id) on delete cascade;
alter table public.collection_items add foreign key(saved_paper_id,user_id) references public.saved_papers(id,user_id) on delete cascade;
create table public.connection_requests (id uuid primary key default gen_random_uuid(), sender uuid not null references auth.users on delete cascade, recipient uuid not null references auth.users on delete cascade, created_at timestamptz not null default now(), check(sender<>recipient), unique(sender,recipient));
create table public.connections (id uuid primary key default gen_random_uuid(), user_a uuid not null references auth.users on delete cascade, user_b uuid not null references auth.users on delete cascade, created_at timestamptz not null default now(), check(user_a<user_b), unique(user_a,user_b));
create table public.conversations (id uuid primary key default gen_random_uuid(), connection_id uuid unique not null references public.connections on delete cascade);
create table public.messages (id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations on delete cascade, sender uuid not null references auth.users on delete cascade, body text not null check(length(body)<=4000), paper_id text, created_at timestamptz not null default now());
create table public.shared_items (id uuid primary key default gen_random_uuid(), connection_id uuid not null references public.connections on delete cascade, sender uuid not null references auth.users on delete cascade, paper_id text not null, note text check(length(note)<=4000), created_at timestamptz not null default now());
create table public.ingestion_jobs (id text primary key, cursor text, lease_until timestamptz, updated_at timestamptz not null default now(), last_error text);
create index requests_recipient on public.connection_requests(recipient);
create index connections_b on public.connections(user_b);
create index messages_conversation on public.messages(conversation_id,created_at);

create function public.unblocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a));
$$;
create function public.connected(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.connections where user_a=least(a,b) and user_b=greatest(a,b)) and public.unblocked(a,b);
$$;
revoke all on function public.unblocked(uuid,uuid), public.connected(uuid,uuid) from public;
grant execute on function public.unblocked(uuid,uuid), public.connected(uuid,uuid) to authenticated;

create function public.bootstrap_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id) values(new.id);
 insert into public.user_preferences(user_id) values(new.id);
 return new;
end $$;
create trigger bootstrap_user after insert on auth.users for each row execute function public.bootstrap_user();

create function public.version_row() returns trigger language plpgsql set search_path='' as $$
begin
 if new.revision<>old.revision then raise exception 'Revision must match current value' using errcode='40001'; end if;
 new.revision=old.revision+1; new.updated_at=now(); return new;
end $$;
create trigger annotation_revision before update on public.annotations for each row execute function public.version_row();

create function public.accept_connection(request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.connection_requests; c uuid;
begin
 select * into r from public.connection_requests where id=request_id and recipient=auth.uid() for update;
 if r.id is null or not public.unblocked(r.sender,r.recipient) then raise exception 'Request unavailable' using errcode='42501'; end if;
 insert into public.connections(user_a,user_b) values(least(r.sender,r.recipient),greatest(r.sender,r.recipient)) on conflict(user_a,user_b) do update set user_a=excluded.user_a returning id into c;
 insert into public.conversations(connection_id) values(c) on conflict do nothing;
 delete from public.connection_requests where id=r.id;
 return c;
end $$;
create function public.send_message(recipient uuid,body text,paper_id text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare c uuid; m uuid;
begin
 if auth.uid() is null or not public.connected(auth.uid(),recipient) then raise exception 'Accepted connection required' using errcode='42501'; end if;
 if length(body)>4000 or (length(trim(body))=0 and paper_id is null) then raise exception 'Invalid message'; end if;
 if (select count(*) from public.messages where sender=auth.uid() and created_at>now()-interval '1 minute')>=30 then raise exception 'Message limit reached'; end if;
 select v.id into c from public.conversations v join public.connections x on x.id=v.connection_id where x.user_a=least(auth.uid(),recipient) and x.user_b=greatest(auth.uid(),recipient);
 insert into public.messages(conversation_id,sender,body,paper_id) values(c,auth.uid(),body,paper_id) returning id into m;
 return m;
end $$;
revoke all on function public.accept_connection(uuid),public.send_message(uuid,text,text) from public;
grant execute on function public.accept_connection(uuid),public.send_message(uuid,text,text) to authenticated;
'''
public_tables=['institutions','journals','authors','papers','paper_authors','paper_sources','paper_identifiers','paper_access_links','research_topics','paper_topics']
for name in public_tables:
 sql+=f'alter table public.{name} enable row level security;\ncreate policy metadata_read on public.{name} for select to authenticated using (true);\ngrant select on public.{name} to authenticated;\n'
for name in owned:
 sql+=f'alter table public.{name} enable row level security;\n'
 if name in ['external_integrations','sync_jobs','audit_events']:
  sql+=f'revoke all on public.{name} from anon,authenticated;\n'
 elif name in ['notifications','institutional_connections']:
  sql+=f'create policy owner_read on public.{name} for select to authenticated using(user_id=auth.uid());\ngrant select on public.{name} to authenticated;\n'
 else:
  sql+=f'create policy owner_all on public.{name} for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());\ngrant select,insert,update,delete on public.{name} to authenticated;\n'
sql+='''
alter table public.profiles enable row level security;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or (public.unblocked(auth.uid(),id) and (visibility='discoverable' or (visibility='connections' and public.connected(auth.uid(),id)))));
create policy profile_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
grant select,update on public.profiles to authenticated;
alter table public.user_preferences enable row level security;
create policy preferences_owner on public.user_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.user_preferences to authenticated;
alter table public.connection_requests enable row level security;
create policy request_read on public.connection_requests for select to authenticated using(auth.uid() in (sender,recipient));
create policy request_insert on public.connection_requests for insert to authenticated with check(sender=auth.uid() and public.unblocked(sender,recipient) and exists(select 1 from public.profiles where id=recipient));
create policy request_delete on public.connection_requests for delete to authenticated using(auth.uid() in (sender,recipient));
grant select,insert,delete on public.connection_requests to authenticated;
alter table public.connections enable row level security;
create policy connection_read on public.connections for select to authenticated using(auth.uid() in (user_a,user_b));
create policy connection_delete on public.connections for delete to authenticated using(auth.uid() in (user_a,user_b));
grant select,delete on public.connections to authenticated;
alter table public.conversations enable row level security;
create policy conversation_read on public.conversations for select to authenticated using(exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b)));
grant select on public.conversations to authenticated;
alter table public.messages enable row level security;
create policy message_read on public.messages for select to authenticated using(exists(select 1 from public.conversations c where c.id=conversation_id));
grant select on public.messages to authenticated;
alter table public.shared_items enable row level security;
create policy share_read on public.shared_items for select to authenticated using(exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b)));
create policy share_insert on public.shared_items for insert to authenticated with check(sender=auth.uid() and exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b)));
grant select,insert on public.shared_items to authenticated;
alter table public.ingestion_jobs enable row level security;
revoke all on public.ingestion_jobs from anon,authenticated;
-- Explicit grants prevent Supabase default grants from opening unpolicied writes.
revoke all on all tables in schema public from anon;
grant all on all tables in schema public to service_role;
'''
Path('supabase/migrations').mkdir(parents=True,exist_ok=True)
Path('supabase/migrations/202611150001_foundation.sql').write_text(sql,encoding='utf-8')
