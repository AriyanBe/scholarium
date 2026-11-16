-- Ensure relationship helper functions cannot be used as arbitrary social-graph oracles.
create or replace function public.unblocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() in (a,b) and not exists(select 1 from public.blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a));
$$;
create or replace function public.connected(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() in (a,b) and exists(select 1 from public.connections where user_a=least(a,b) and user_b=greatest(a,b)) and public.unblocked(a,b);
$$;
revoke execute on function public.bootstrap_user(),public.version_row() from public,anon,authenticated;

create function public.limit_requests() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select count(*) from public.connection_requests where sender=new.sender and created_at>now()-interval '1 day')>=20 then raise exception 'Daily connection request limit reached'; end if;
 return new;
end $$;
create trigger request_limit before insert on public.connection_requests for each row execute function public.limit_requests();
revoke execute on function public.limit_requests() from public,anon,authenticated;

-- A client cannot grant itself a verified affiliation by writing profile fields.
-- No client write policies exist for institutional_connections or institutions.
alter table public.saved_papers add column revision integer not null default 1;
create trigger library_revision before update on public.saved_papers for each row execute function public.version_row();

-- Atomic ingestion runs must never reuse an expired lease held by another process.
alter table public.ingestion_jobs add column lease_token uuid;

-- Never allow private source documents into public object storage.
-- This release intentionally creates no buckets.
