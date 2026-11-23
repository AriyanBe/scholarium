-- Additive web-first support. Existing mobile contracts and policies remain.
create table public.research_follows (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 kind text not null check(kind in ('author','journal')),
 provider_id text not null check(provider_id ~ '^[AS][0-9]+$'),
 label text not null check(length(label) between 1 and 500),
 created_at timestamptz not null default now(),
 unique(user_id,kind,provider_id),
 check((kind='author' and provider_id like 'A%') or (kind='journal' and provider_id like 'S%'))
);
create index research_follows_owner on public.research_follows(user_id);
alter table public.research_follows enable row level security;
create policy owner_all on public.research_follows for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.research_follows from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.research_follows to authenticated;

revoke all on public.research_follows from anon;

alter table public.messages add column paper_snapshot jsonb;
create function public.send_research_message(recipient uuid,body text,paper jsonb default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare message_id uuid;
begin
 if paper is not null and (jsonb_typeof(paper)<>'object' or octet_length(paper::text)>100000 or jsonb_typeof(paper->'title') is distinct from 'string' or jsonb_typeof(paper->'id') is distinct from 'string' or length(trim(paper->>'title'))=0 or length(trim(paper->>'id'))=0) then raise exception 'Invalid paper reference'; end if;
 message_id:=public.send_message(recipient,body,case when paper is null then null else paper->>'id' end);
 update public.messages set paper_snapshot=paper where id=message_id and sender=auth.uid();
 return message_id;
end $$;
revoke all on function public.send_research_message(uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.send_research_message(uuid,text,jsonb) to authenticated;

create index annotations_paper_owner on public.annotations(user_id,paper_id);
create index progress_paper_owner on public.reading_progress(user_id,paper_id);
-- Deliberately no institutional entitlement or profile verification write policy.
