-- Ensure relationship helper functions cannot be used as arbitrary social-graph oracles.
create or replace function public.unblocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() in (a,b) and not exists(select 1 from public.blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a));
$$;
create or replace function public.connected(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() in (a,b) and exists(select 1 from public.connections where user_a=least(a,b) and user_b=greatest(a,b)) and public.unblocked(a,b);
$$;
revoke execute on function public.bootstrap_user(),public.version_row() from public,anon,authenticated,service_role;

create function public.limit_requests() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or new.sender<>auth.uid() then raise exception 'Sender must be the authenticated user' using errcode='42501'; end if;
 new.created_at=now(); -- Client-supplied timestamps cannot evade the daily cap.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('researcher:request:' || new.sender::text,0));
 if (select count(*) from public.audit_events where user_id=new.sender and action='connection_request' and created_at>now()-interval '1 day')>=20 then raise exception 'Daily connection request limit reached'; end if;
 insert into public.audit_events(user_id,action) values(new.sender,'connection_request');
 return new;
end $$;
create trigger request_limit before insert on public.connection_requests for each row execute function public.limit_requests();
revoke execute on function public.limit_requests() from public,anon,authenticated,service_role;

-- A client cannot grant itself a verified affiliation by writing profile fields.
-- No client write policies exist for institutional_connections or institutions.
alter table public.saved_papers add column revision integer not null default 1;
alter table public.saved_papers add constraint saved_papers_positive_revision check(revision>0);
alter table public.annotations add constraint annotations_positive_revision check(revision>0);
create trigger library_revision before update on public.saved_papers for each row execute function public.version_row();

-- Atomic ingestion runs must never reuse an expired lease held by another process.
alter table public.ingestion_jobs add column lease_token uuid;

-- Composite FK enforces ownership; this trigger also enforces a real hierarchy.
create function public.validate_collection_parent() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('researcher:collections:' || new.user_id::text,0));
 if new.parent_id is not null and (new.parent_id=new.id or exists(
  with recursive ancestors as (
   select c.id,c.parent_id,array[c.id] as visited from public.collections c where c.id=new.parent_id and c.user_id=new.user_id
   union all
   select c.id,c.parent_id,a.visited || c.id from public.collections c join ancestors a on c.id=a.parent_id
    where c.user_id=new.user_id and not c.id=any(a.visited)
  ) select 1 from ancestors where id=new.id
 )) then raise exception 'Collection hierarchy cannot contain a cycle' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function public.validate_collection_parent() from public,anon,authenticated,service_role;
create trigger collection_parent_check before insert or update of parent_id,user_id on public.collections
for each row execute function public.validate_collection_parent();

-- Never allow private source documents into public object storage.
-- This release intentionally creates no buckets.
