-- A null timestamp represents an already complete account at rollout.
create table researcher_private.profile_onboarding (
  user_id uuid primary key references auth.users on delete cascade,
  acknowledged_at timestamptz
);
alter table researcher_private.profile_onboarding enable row level security;
revoke all on researcher_private.profile_onboarding from public, anon, authenticated, service_role;

insert into researcher_private.profile_onboarding(user_id)
select p.id from public.profiles p join public.user_preferences u on u.user_id=p.id
where p.display_name ~ '[^[:space:]]'
  and exists(select 1 from unnest(u.interests) item where item ~ '[^[:space:]]');

create function researcher_private.profile_complete() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from researcher_private.profile_onboarding o
    join public.profiles p on p.id=o.user_id
    join public.user_preferences u on u.user_id=o.user_id
    where o.user_id=(select auth.uid())
      and p.display_name ~ '[^[:space:]]'
      and exists(select 1 from unnest(u.interests) item where item ~ '[^[:space:]]')
  );
$$;
revoke all on function researcher_private.profile_complete() from public,anon,authenticated,service_role;
grant execute on function researcher_private.profile_complete() to authenticated;

create function public.profile_onboarding_status() returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'complete', researcher_private.profile_complete(),
    'displayName', coalesce((select display_name from public.profiles where id=(select auth.uid())), ''),
    'interests', coalesce((select interests from public.user_preferences where user_id=(select auth.uid())), '{}'::text[])
  );
$$;

create function public.complete_profile_onboarding(name_input text, interests_input text[], acknowledged boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  owner uuid := (select auth.uid());
  display text := btrim(regexp_replace(coalesce(name_input,''), '[[:space:]]+', ' ', 'g'));
  interests_normalized text[];
begin
  if owner is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if acknowledged is distinct from true or length(display) not between 1 and 120
     or coalesce(cardinality(interests_input),0) not between 1 and 50
     or coalesce(array_ndims(interests_input),0) <> 1
     or exists(select 1 from unnest(interests_input) item where length(item)>1000) then
    raise exception 'Invalid profile completion fields' using errcode='22023';
  end if;
  select array_agg(term order by position) into interests_normalized
  from (
    select distinct on (lower(term)) term, position
    from (
      select btrim(regexp_replace(item,'[[:space:]]+',' ','g')) as term, position
      from unnest(interests_input) with ordinality as input(item,position)
    ) cleaned where length(term)>0
    order by lower(term), position
  ) normalized;
  if interests_normalized is null or exists(select 1 from unnest(interests_normalized) item where length(item)>100) then
    raise exception 'Provide at least one research interest of up to 100 characters' using errcode='22023';
  end if;
  insert into public.profiles(id,display_name) values(owner,display)
    on conflict(id) do update set display_name=excluded.display_name;
  insert into public.user_preferences(user_id,interests) values(owner,interests_normalized)
    on conflict(user_id) do update set interests=excluded.interests;
  insert into researcher_private.profile_onboarding(user_id,acknowledged_at) values(owner,now())
    on conflict(user_id) do nothing;
end;
$$;

revoke all on function public.profile_onboarding_status(), public.complete_profile_onboarding(text,text[],boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.profile_onboarding_status(), public.complete_profile_onboarding(text,text[],boolean)
  to authenticated;

-- Keep existing ownership/membership policies and add a caller prerequisite.
create policy onboarding_profile_visibility on public.profiles as restrictive for select to authenticated
  using (id=(select auth.uid()) or (select researcher_private.profile_complete()));
do $$
declare relation text;
begin
  foreach relation in array array[
    'saved_papers','collections','collection_items','annotations','reading_progress',
    'saved_searches','notifications','institutional_connections','journal_follows','author_follows',
    'research_follows','connection_requests','connections','conversations','messages','shared_items',
    'research_projects','project_entries','project_members','project_shared_items','project_highlight_comments'
  ] loop
    execute format(
      'create policy completed_profile_required on public.%I as restrictive to authenticated using ((select researcher_private.profile_complete())) with check ((select researcher_private.profile_complete()))',
      relation
    );
  end loop;
end $$;

create function researcher_private.require_profile() returns void
language plpgsql stable security invoker set search_path='' as $$
begin
  if not researcher_private.profile_complete() then
    raise exception 'Complete your Researcher profile first' using errcode='42501';
  end if;
end;
$$;
revoke all on function researcher_private.require_profile() from public,anon,authenticated,service_role;

-- Exposed security-definer capabilities must check completion before bypassing RLS.
alter function public.accept_connection(uuid) set schema researcher_private;
alter function public.send_message(uuid,text,text) set schema researcher_private;
alter function public.send_research_message(uuid,text,jsonb) set schema researcher_private;
alter function public.manage_project_member(uuid,uuid,text) set schema researcher_private;
alter function public.respond_to_project(uuid,boolean) set schema researcher_private;
alter function public.pending_project_invitations() set schema researcher_private;
alter function public.share_project_paper(uuid,uuid) set schema researcher_private;
alter function public.share_project_highlight(uuid,uuid,text) set schema researcher_private;
alter function public.transfer_research_project(uuid,uuid,integer) set schema researcher_private;
revoke all on function researcher_private.accept_connection(uuid), researcher_private.send_message(uuid,text,text),
  researcher_private.send_research_message(uuid,text,jsonb), researcher_private.manage_project_member(uuid,uuid,text),
  researcher_private.respond_to_project(uuid,boolean), researcher_private.pending_project_invitations(),
  researcher_private.share_project_paper(uuid,uuid), researcher_private.share_project_highlight(uuid,uuid,text),
  researcher_private.transfer_research_project(uuid,uuid,integer) from public,anon,authenticated,service_role;

create function public.accept_connection(request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); return researcher_private.accept_connection(request_id); end $$;
create function public.send_message(recipient uuid,body text,paper_id text default null) returns uuid
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); return researcher_private.send_message(recipient,body,paper_id); end $$;
create function public.send_research_message(recipient uuid,body text,paper jsonb default null) returns uuid
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); return researcher_private.send_research_message(recipient,body,paper); end $$;
create function public.manage_project_member(project uuid,person uuid,requested_role text) returns void
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); perform researcher_private.manage_project_member(project,person,requested_role); end $$;
create function public.respond_to_project(project uuid,accept boolean) returns void
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); perform researcher_private.respond_to_project(project,accept); end $$;
create function public.pending_project_invitations()
returns table(project_id uuid,title text,inviter uuid,role text)
language plpgsql stable security definer set search_path='' as $$
begin
  perform researcher_private.require_profile();
  return query select * from researcher_private.pending_project_invitations();
end $$;
create function public.share_project_paper(project uuid,saved uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); return researcher_private.share_project_paper(project,saved); end $$;
create function public.share_project_highlight(project uuid,annotation uuid,note text default '') returns uuid
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); return researcher_private.share_project_highlight(project,annotation,note); end $$;
create function public.transfer_research_project(project uuid,recipient uuid,expected_revision integer) returns void
language plpgsql security definer set search_path='' as $$
begin perform researcher_private.require_profile(); perform researcher_private.transfer_research_project(project,recipient,expected_revision); end $$;

revoke all on function public.accept_connection(uuid), public.send_message(uuid,text,text),
  public.send_research_message(uuid,text,jsonb), public.manage_project_member(uuid,uuid,text),
  public.respond_to_project(uuid,boolean), public.pending_project_invitations(),
  public.share_project_paper(uuid,uuid), public.share_project_highlight(uuid,uuid,text),
  public.transfer_research_project(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.accept_connection(uuid), public.send_message(uuid,text,text),
  public.send_research_message(uuid,text,jsonb), public.manage_project_member(uuid,uuid,text),
  public.respond_to_project(uuid,boolean), public.pending_project_invitations(),
  public.share_project_paper(uuid,uuid), public.share_project_highlight(uuid,uuid,text),
  public.transfer_research_project(uuid,uuid,integer) to authenticated;
