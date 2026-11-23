create schema researcher_private;
revoke all on schema researcher_private from public, anon, authenticated, service_role;
grant usage on schema researcher_private to authenticated;

create table public.project_members (
  project_id uuid not null references public.research_projects on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('editor','viewer')),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (project_id,user_id)
);
create index project_members_by_user on public.project_members(user_id,project_id);

create function researcher_private.project_role(target uuid) returns text
language sql stable security definer set search_path='' as $$
  select case when p.user_id=(select auth.uid()) then 'owner' else m.role end
  from public.research_projects p
  left join public.project_members m on m.project_id=p.id and m.user_id=(select auth.uid())
    and m.accepted_at is not null and public.connected(p.user_id,m.user_id)
  where p.id=target and (p.user_id=(select auth.uid()) or m.user_id is not null);
$$;
revoke all on function researcher_private.project_role(uuid) from public,anon,authenticated,service_role;
grant execute on function researcher_private.project_role(uuid) to authenticated;

create policy project_member_read on public.research_projects for select to authenticated
using (researcher_private.project_role(id) is not null);

create table public.project_shared_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.research_projects on delete cascade,
  author_id uuid default auth.uid() references auth.users on delete set null,
  kind text not null check (kind in ('paper','note','highlight')),
  title text not null check (length(btrim(title)) between 1 and 500),
  body text not null default '' check (length(body)<=6000),
  paper_id text check (length(paper_id) between 1 and 400),
  metadata jsonb,
  source_annotation_id uuid references public.annotations on delete cascade,
  page integer check (page>=0),
  document_id text check (length(document_id) between 1 and 1000),
  excerpt text check (length(excerpt) between 1 and 500),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id,id),
  unique(project_id,source_annotation_id),
  check (
    (kind='paper' and metadata is not null and jsonb_typeof(metadata)='object'
      and octet_length(metadata::text)<=80000 and paper_id is not null
      and source_annotation_id is null and page is null and excerpt is null and document_id is null)
    or (kind='note' and metadata is null and paper_id is null and source_annotation_id is null
      and page is null and excerpt is null and document_id is null)
    or (kind='highlight' and metadata is null and paper_id is not null and source_annotation_id is not null
      and page is not null and excerpt is not null and document_id is not null)
  )
);
create unique index project_shared_paper_unique on public.project_shared_items(project_id,paper_id) where kind='paper';
create index project_shared_items_recent on public.project_shared_items(project_id,updated_at desc,id);
create index project_shared_items_author on public.project_shared_items(author_id);
create index project_shared_items_annotation on public.project_shared_items(source_annotation_id);

create table public.project_highlight_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  item_id uuid not null,
  author_id uuid not null default auth.uid() references auth.users on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key(project_id,item_id) references public.project_shared_items(project_id,id) on delete cascade
);
create index project_comments_by_item on public.project_highlight_comments(project_id,item_id,created_at,id);
create index project_comments_author on public.project_highlight_comments(author_id);

alter table public.project_members enable row level security;
alter table public.project_shared_items enable row level security;
alter table public.project_highlight_comments enable row level security;
revoke all on public.project_members,public.project_shared_items,public.project_highlight_comments from public,anon,authenticated,service_role;
grant select on public.project_members to authenticated;
grant select,delete on public.project_shared_items to authenticated;
grant update(title,body) on public.project_shared_items to authenticated;
grant insert(project_id,kind,title,body) on public.project_shared_items to authenticated;
grant select,delete on public.project_highlight_comments to authenticated;
grant insert(project_id,item_id,body) on public.project_highlight_comments to authenticated;

create policy project_members_read on public.project_members for select to authenticated
using (user_id=(select auth.uid()) or researcher_private.project_role(project_id)='owner');
create policy project_shared_read on public.project_shared_items for select to authenticated
using (researcher_private.project_role(project_id) is not null);
create policy project_shared_insert on public.project_shared_items for insert to authenticated
with check (kind='note' and author_id=(select auth.uid()) and researcher_private.project_role(project_id) in ('owner','editor'));
create policy project_shared_update on public.project_shared_items for update to authenticated
using (kind='note' and researcher_private.project_role(project_id) in ('owner','editor'))
with check (kind='note' and researcher_private.project_role(project_id) in ('owner','editor'));
create policy project_shared_remove on public.project_shared_items for delete to authenticated
using (researcher_private.project_role(project_id)='owner' or
  (author_id=(select auth.uid()) and researcher_private.project_role(project_id) is not null));
create trigger shared_project_item_version before update on public.project_shared_items
for each row execute function public.version_row();

create policy project_comment_read on public.project_highlight_comments for select to authenticated
using (researcher_private.project_role(project_id) is not null);
create policy project_comment_insert on public.project_highlight_comments for insert to authenticated
with check (
  author_id=(select auth.uid()) and researcher_private.project_role(project_id) in ('owner','editor')
  and exists(select 1 from public.project_shared_items i where i.id=item_id and i.project_id=project_highlight_comments.project_id and i.kind='highlight')
);
create policy project_comment_remove on public.project_highlight_comments for delete to authenticated
using (researcher_private.project_role(project_id)='owner' or
  (author_id=(select auth.uid()) and researcher_private.project_role(project_id) is not null));

create function public.manage_project_member(project uuid, person uuid, requested_role text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.research_projects where id=project and user_id=(select auth.uid()) for update;
  if not found or person=(select auth.uid()) then raise exception 'Project membership unavailable' using errcode='42501'; end if;
  if requested_role='remove' then
    delete from public.project_members where project_id=project and user_id=person;
  elsif requested_role in ('editor','viewer') and public.connected((select auth.uid()),person) then
    if not exists(select 1 from public.project_members where project_id=project and user_id=person)
        and (select count(*) from public.project_members where project_id=project)>=30 then
      raise exception 'Project member limit reached';
    end if;
    insert into public.project_members(project_id,user_id,role) values(project,person,requested_role)
    on conflict(project_id,user_id) do update set role=excluded.role;
  else
    raise exception 'An accepted connection and a valid role are required' using errcode='42501';
  end if;
end
$$;

create function public.respond_to_project(project uuid, accept boolean)
returns void language plpgsql security definer set search_path='' as $$
declare project_owner uuid;
begin
  select user_id into project_owner from public.research_projects where id=project for update;
  if (select auth.uid()) is null or project_owner is null then
    raise exception 'Project invitation unavailable' using errcode='42501';
  end if;
  if accept is true and public.connected(project_owner,(select auth.uid())) then
    update public.project_members set accepted_at=coalesce(accepted_at,now())
    where project_id=project and user_id=(select auth.uid());
  elsif accept is false then
    delete from public.project_members where project_id=project and user_id=(select auth.uid());
  else
    raise exception 'Project invitation unavailable' using errcode='42501';
  end if;
  if not found then raise exception 'Project invitation unavailable' using errcode='42501'; end if;
end
$$;

create function public.pending_project_invitations()
returns table(project_id uuid, title text, inviter uuid, role text)
language sql stable security definer set search_path='' as $$
  select p.id, p.title, p.user_id, m.role
  from public.project_members m
  join public.research_projects p on p.id=m.project_id
  where m.user_id=(select auth.uid()) and m.accepted_at is null and public.connected(p.user_id,m.user_id)
  order by m.invited_at desc, p.id
  limit 50
$$;

create function public.share_project_paper(project uuid, saved uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare source public.saved_papers;
declare item uuid;
declare snapshot jsonb;
begin
  if coalesce(researcher_private.project_role(project),'') not in ('owner','editor') then
    raise exception 'Project write access required' using errcode='42501';
  end if;
  select * into source from public.saved_papers where id=saved and user_id=(select auth.uid());
  if not found or source.metadata->>'title' is null then
    raise exception 'Saved paper unavailable' using errcode='42501';
  end if;
  -- Whitelist bibliographic metadata. Personal notes and tags are outside the snapshot.
  snapshot := jsonb_build_object('id',source.paper_id,'title',left(source.metadata->>'title',500),
    'authors',coalesce(source.metadata->'authors','[]'::jsonb),
    'journal',coalesce(source.metadata->'journal','""'::jsonb),'published',source.metadata->'published',
    'doi',source.metadata->'doi','pmid',source.metadata->'pmid',
    'kind',coalesce(source.metadata->'kind','"other"'::jsonb),
    'openAccess',coalesce(source.metadata->'openAccess','false'::jsonb),'sources','[]'::jsonb);
  insert into public.project_shared_items(project_id,kind,title,paper_id,metadata)
  values(project,'paper',snapshot->>'title',source.paper_id,snapshot) returning id into item;
  return item;
end
$$;

create function public.share_project_highlight(project uuid, annotation uuid, note text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare source public.annotations;
declare item uuid;
begin
  if coalesce(researcher_private.project_role(project),'') not in ('owner','editor') then
    raise exception 'Project write access required' using errcode='42501';
  end if;
  select * into source from public.annotations
    where id=annotation and user_id=(select auth.uid()) and kind='highlight';
  if not found then raise exception 'Highlight unavailable' using errcode='42501'; end if;
  if length(source.text) not between 1 and 500 or length(coalesce(note,''))>2000
     or coalesce(length(source.bounds->>'document'),0) not between 1 and 1000 then
    raise exception 'Choose an anchored highlight of at most 500 characters';
  end if;
  insert into public.project_shared_items(project_id,kind,title,paper_id,source_annotation_id,page,document_id,excerpt,body)
  values(project,'highlight','Shared highlight',source.paper_id,source.id,source.page,source.bounds->>'document',source.text,coalesce(note,''))
  returning id into item;
  return item;
end
$$;

create function public.transfer_research_project(project uuid, recipient uuid, expected_revision integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.research_projects
  where id=project and user_id=(select auth.uid()) and revision=expected_revision for update;
  if not found then raise exception 'Project unavailable or changed' using errcode='42501'; end if;
  if not public.connected((select auth.uid()),recipient)
    or not exists(select 1 from public.project_members where project_id=project and user_id=recipient and accepted_at is not null)
    or exists(select 1 from public.project_members where project_id=project and user_id<>recipient)
    or exists(select 1 from public.project_entries where project_id=project) then
    raise exception 'Transfer requires one accepted collaborator and no private project entries';
  end if;
  delete from public.project_members where project_id=project and user_id=recipient;
  update public.research_projects set user_id=recipient where id=project;
end
$$;

revoke all on function public.manage_project_member(uuid,uuid,text), public.respond_to_project(uuid,boolean),
  public.share_project_paper(uuid,uuid), public.share_project_highlight(uuid,uuid,text),
  public.transfer_research_project(uuid,uuid,integer), public.pending_project_invitations() from public,anon,authenticated,service_role;
grant execute on function public.manage_project_member(uuid,uuid,text), public.respond_to_project(uuid,boolean),
  public.share_project_paper(uuid,uuid), public.share_project_highlight(uuid,uuid,text),
  public.transfer_research_project(uuid,uuid,integer), public.pending_project_invitations() to authenticated;
