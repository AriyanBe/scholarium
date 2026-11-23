-- Researcher initial schema. auth.users is the permanent identity.
create extension if not exists pgcrypto with schema extensions;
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
create table public.institutional_connections (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, institution_id uuid not null references public.institutions, verified_at timestamptz, entitlement text not null default 'unverified' check(entitlement='unverified'), unique(user_id,institution_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index institutional_connections_owner on public.institutional_connections(user_id);
create table public.journal_follows (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, journal_id uuid not null references public.journals on delete cascade, unique(user_id,journal_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index journal_follows_owner on public.journal_follows(user_id);
create table public.author_follows (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, author_id uuid not null references public.authors on delete cascade, unique(user_id,author_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index author_follows_owner on public.author_follows(user_id);
create table public.saved_papers (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, paper_id text not null, metadata jsonb not null, status text not null default 'to_read' check(status in ('to_read','reading','finished','archived')), favorite boolean not null default false, tags text[] not null default '{}', note text not null default '' check(length(note)<=100000), unique(user_id,paper_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index saved_papers_owner on public.saved_papers(user_id);
create table public.collections (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, name text not null check(length(name) between 1 and 200), parent_id uuid, unique(id,user_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index collections_owner on public.collections(user_id);
create table public.collection_items (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, collection_id uuid not null, saved_paper_id uuid not null, unique(collection_id,saved_paper_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index collection_items_owner on public.collection_items(user_id);
create table public.annotations (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, paper_id text not null, page integer not null check(page>=0), kind text not null check(kind in ('highlight','underline','note','bookmark')), bounds jsonb, text text not null default '', revision integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index annotations_owner on public.annotations(user_id);
create table public.reading_progress (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, paper_id text not null, page integer not null default 0 check(page>=0), fraction numeric not null default 0 check(fraction between 0 and 1), unique(user_id,paper_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index reading_progress_owner on public.reading_progress(user_id);
create table public.saved_searches (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, name text not null, query jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index saved_searches_owner on public.saved_searches(user_id);
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, kind text not null, payload jsonb not null, read_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index notifications_owner on public.notifications(user_id);
create table public.external_integrations (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, provider text not null, external_user_id text not null, ciphertext text not null, unique(user_id,provider), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index external_integrations_owner on public.external_integrations(user_id);
create table public.sync_jobs (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, provider text not null, cursor text, status text not null default 'pending', error_code text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index sync_jobs_owner on public.sync_jobs(user_id);
create table public.audit_events (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, action text not null, metadata jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index audit_events_owner on public.audit_events(user_id);
create table public.blocks (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, blocked_id uuid not null references auth.users on delete cascade, check(user_id<>blocked_id), unique(user_id,blocked_id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index blocks_owner on public.blocks(user_id);
create table public.reports (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, reported_id uuid not null references auth.users on delete cascade, reason text not null check(length(reason) between 1 and 2000), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index reports_owner on public.reports(user_id);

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
 select auth.uid() in (a,b) and not exists(select 1 from public.blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a));
$$;
create function public.connected(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() in (a,b) and exists(select 1 from public.connections where user_a=least(a,b) and user_b=greatest(a,b)) and public.unblocked(a,b);
$$;
revoke all on function public.unblocked(uuid,uuid), public.connected(uuid,uuid) from public,anon,service_role;
grant execute on function public.unblocked(uuid,uuid), public.connected(uuid,uuid) to authenticated;

create function public.bootstrap_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id) values(new.id);
 insert into public.user_preferences(user_id) values(new.id);
 return new;
end $$;
revoke all on function public.bootstrap_user() from public,anon,authenticated,service_role;
create trigger bootstrap_user after insert on auth.users for each row execute function public.bootstrap_user();

create function public.version_row() returns trigger language plpgsql set search_path='' as $$
begin
 if new.revision<>old.revision then raise exception 'Revision must match current value' using errcode='40001'; end if;
 new.revision=old.revision+1; new.updated_at=now(); return new;
end $$;
revoke all on function public.version_row() from public,anon,authenticated,service_role;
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
 if body is null or length(body)>4000 or (length(trim(body))=0 and paper_id is null) then raise exception 'Invalid message'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('researcher:message:' || auth.uid()::text,0));
 if (select count(*) from public.audit_events where user_id=auth.uid() and action='message_sent' and created_at>now()-interval '1 minute')>=30 then raise exception 'Message limit reached'; end if;
 select v.id into c from public.conversations v join public.connections x on x.id=v.connection_id where x.user_a=least(auth.uid(),recipient) and x.user_b=greatest(auth.uid(),recipient);
 insert into public.messages(conversation_id,sender,body,paper_id) values(c,auth.uid(),body,paper_id) returning id into m;
 insert into public.audit_events(user_id,action) values(auth.uid(),'message_sent');
 return m;
end $$;
revoke all on function public.accept_connection(uuid),public.send_message(uuid,text,text) from public,anon,service_role;
grant execute on function public.accept_connection(uuid),public.send_message(uuid,text,text) to authenticated;
alter table public.institutions enable row level security;
revoke all on public.institutions from public,anon,authenticated,service_role;
create policy metadata_read on public.institutions for select to authenticated using (true);
grant select on public.institutions to authenticated;
alter table public.journals enable row level security;
revoke all on public.journals from public,anon,authenticated,service_role;
create policy metadata_read on public.journals for select to authenticated using (true);
grant select on public.journals to authenticated;
alter table public.authors enable row level security;
revoke all on public.authors from public,anon,authenticated,service_role;
create policy metadata_read on public.authors for select to authenticated using (true);
grant select on public.authors to authenticated;
alter table public.papers enable row level security;
revoke all on public.papers from public,anon,authenticated,service_role;
create policy metadata_read on public.papers for select to authenticated using (true);
grant select on public.papers to authenticated;
alter table public.paper_authors enable row level security;
revoke all on public.paper_authors from public,anon,authenticated,service_role;
create policy metadata_read on public.paper_authors for select to authenticated using (true);
grant select on public.paper_authors to authenticated;
alter table public.paper_sources enable row level security;
revoke all on public.paper_sources from public,anon,authenticated,service_role;
create policy metadata_read on public.paper_sources for select to authenticated using (true);
grant select on public.paper_sources to authenticated;
alter table public.paper_identifiers enable row level security;
revoke all on public.paper_identifiers from public,anon,authenticated,service_role;
create policy metadata_read on public.paper_identifiers for select to authenticated using (true);
grant select on public.paper_identifiers to authenticated;
alter table public.paper_access_links enable row level security;
revoke all on public.paper_access_links from public,anon,authenticated,service_role;
create policy metadata_read on public.paper_access_links for select to authenticated using (true);
grant select on public.paper_access_links to authenticated;
alter table public.research_topics enable row level security;
revoke all on public.research_topics from public,anon,authenticated,service_role;
create policy metadata_read on public.research_topics for select to authenticated using (true);
grant select on public.research_topics to authenticated;
alter table public.paper_topics enable row level security;
revoke all on public.paper_topics from public,anon,authenticated,service_role;
create policy metadata_read on public.paper_topics for select to authenticated using (true);
grant select on public.paper_topics to authenticated;
alter table public.institutional_connections enable row level security;
revoke all on public.institutional_connections from public,anon,authenticated,service_role;
create policy owner_read on public.institutional_connections for select to authenticated using(user_id=auth.uid());
grant select on public.institutional_connections to authenticated;
alter table public.journal_follows enable row level security;
revoke all on public.journal_follows from public,anon,authenticated,service_role;
create policy owner_all on public.journal_follows for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.journal_follows to authenticated;
alter table public.author_follows enable row level security;
revoke all on public.author_follows from public,anon,authenticated,service_role;
create policy owner_all on public.author_follows for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.author_follows to authenticated;
alter table public.saved_papers enable row level security;
revoke all on public.saved_papers from public,anon,authenticated,service_role;
create policy owner_all on public.saved_papers for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.saved_papers to authenticated;
alter table public.collections enable row level security;
revoke all on public.collections from public,anon,authenticated,service_role;
create policy owner_all on public.collections for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.collections to authenticated;
alter table public.collection_items enable row level security;
revoke all on public.collection_items from public,anon,authenticated,service_role;
create policy owner_all on public.collection_items for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.collection_items to authenticated;
alter table public.annotations enable row level security;
revoke all on public.annotations from public,anon,authenticated,service_role;
create policy owner_all on public.annotations for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.annotations to authenticated;
alter table public.reading_progress enable row level security;
revoke all on public.reading_progress from public,anon,authenticated,service_role;
create policy owner_all on public.reading_progress for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.reading_progress to authenticated;
alter table public.saved_searches enable row level security;
revoke all on public.saved_searches from public,anon,authenticated,service_role;
create policy owner_all on public.saved_searches for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.saved_searches to authenticated;
alter table public.notifications enable row level security;
revoke all on public.notifications from public,anon,authenticated,service_role;
create policy owner_read on public.notifications for select to authenticated using(user_id=auth.uid());
grant select on public.notifications to authenticated;
alter table public.external_integrations enable row level security;
revoke all on public.external_integrations from public,anon,authenticated,service_role;
revoke all on public.external_integrations from anon,authenticated;
alter table public.sync_jobs enable row level security;
revoke all on public.sync_jobs from public,anon,authenticated,service_role;
revoke all on public.sync_jobs from anon,authenticated;
alter table public.audit_events enable row level security;
revoke all on public.audit_events from public,anon,authenticated,service_role;
revoke all on public.audit_events from anon,authenticated;
alter table public.blocks enable row level security;
revoke all on public.blocks from public,anon,authenticated,service_role;
create policy owner_all on public.blocks for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.blocks to authenticated;
alter table public.reports enable row level security;
revoke all on public.reports from public,anon,authenticated,service_role;
create policy owner_all on public.reports for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.reports to authenticated;

alter table public.profiles enable row level security;
revoke all on public.profiles from public,anon,authenticated,service_role;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or (public.unblocked(auth.uid(),id) and (visibility='discoverable' or (visibility='connections' and public.connected(auth.uid(),id)))));
create policy profile_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
grant select,update on public.profiles to authenticated;
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public,anon,authenticated,service_role;
create policy preferences_owner on public.user_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.user_preferences to authenticated;
alter table public.connection_requests enable row level security;
revoke all on public.connection_requests from public,anon,authenticated,service_role;
create policy request_read on public.connection_requests for select to authenticated using(auth.uid() in (sender,recipient));
create policy request_insert on public.connection_requests for insert to authenticated with check(sender=auth.uid() and public.unblocked(sender,recipient) and exists(select 1 from public.profiles where id=recipient));
create policy request_delete on public.connection_requests for delete to authenticated using(auth.uid() in (sender,recipient));
grant select,insert,delete on public.connection_requests to authenticated;
alter table public.connections enable row level security;
revoke all on public.connections from public,anon,authenticated,service_role;
create policy connection_read on public.connections for select to authenticated using(auth.uid() in (user_a,user_b));
create policy connection_delete on public.connections for delete to authenticated using(auth.uid() in (user_a,user_b));
grant select,delete on public.connections to authenticated;
alter table public.conversations enable row level security;
revoke all on public.conversations from public,anon,authenticated,service_role;
create policy conversation_read on public.conversations for select to authenticated using(exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b)));
grant select on public.conversations to authenticated;
alter table public.messages enable row level security;
revoke all on public.messages from public,anon,authenticated,service_role;
create policy message_read on public.messages for select to authenticated using(exists(select 1 from public.conversations c where c.id=conversation_id));
grant select on public.messages to authenticated;
alter table public.shared_items enable row level security;
revoke all on public.shared_items from public,anon,authenticated,service_role;
create policy share_read on public.shared_items for select to authenticated using(exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b)));
create policy share_insert on public.shared_items for insert to authenticated with check(sender=auth.uid() and exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b)));
grant select,insert on public.shared_items to authenticated;
alter table public.ingestion_jobs enable row level security;
revoke all on public.ingestion_jobs from public,anon,authenticated,service_role;
revoke all on public.ingestion_jobs from anon,authenticated;
-- Only current server operations need service-role SQL access. BYPASSRLS is
-- platform-managed, but it does not bypass these table privilege checks.
grant select,insert,update,delete on public.external_integrations,
 public.papers,public.paper_sources,public.ingestion_jobs to service_role;
-- Do not grant schema-wide privileges: unrelated extension/application objects
-- must not be widened or revoked by this application migration.

-- FK lookup indexes for deletion checks/cascades and private lookup policies.
create index paper_authors_author on public.paper_authors(author_id);
create index paper_sources_paper on public.paper_sources(paper_id);
create index paper_identifiers_paper on public.paper_identifiers(paper_id);
create index paper_access_links_paper on public.paper_access_links(paper_id);
create index paper_topics_topic on public.paper_topics(topic_id);
create index institutional_connections_institution on public.institutional_connections(institution_id);
create index journal_follows_journal on public.journal_follows(journal_id);
create index author_follows_author on public.author_follows(author_id);
create index collections_parent on public.collections(parent_id,user_id);
create index collection_items_saved on public.collection_items(saved_paper_id,user_id);
create index blocks_target on public.blocks(blocked_id);
create index reports_target on public.reports(reported_id);
create index messages_sender_time on public.messages(sender,created_at);
create index audit_events_rate on public.audit_events(user_id,action,created_at);
create index shared_items_connection on public.shared_items(connection_id);
create index shared_items_sender on public.shared_items(sender);
alter table public.collections add constraint collections_not_own_parent check(parent_id is distinct from id);
