create table public.research_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 12000),
  archived boolean not null default false,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index research_projects_owner_recent on public.research_projects (user_id, updated_at desc, id);

create table public.project_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  kind text not null check (kind in ('paper','collection','question','note','figure','dataset','code','task','milestone')),
  title text not null default '' check (length(title) <= 200),
  body text not null default '' check (length(body) <= 12000),
  url text check (length(url) <= 2048 and url ~ '^https://[^/?#@]+([/?#].*)?$'),
  saved_paper_id uuid,
  collection_id uuid,
  due_date date,
  done boolean not null default false,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id,user_id) references public.research_projects(id,user_id) on delete cascade,
  foreign key (saved_paper_id,user_id) references public.saved_papers(id,user_id) on delete cascade,
  foreign key (collection_id,user_id) references public.collections(id,user_id) on delete cascade,
  unique (project_id,saved_paper_id),
  unique (project_id,collection_id),
  check (
    (kind='paper' and saved_paper_id is not null and collection_id is null and title='' and body='')
    or (kind='collection' and collection_id is not null and saved_paper_id is null and title='' and body='')
    or (kind not in ('paper','collection') and saved_paper_id is null and collection_id is null and length(btrim(title)) > 0)
  ),
  check ((url is not null) = (kind in ('figure','dataset','code'))),
  check (kind in ('task','milestone') or (due_date is null and not done))
);
create index project_entries_recent on public.project_entries(project_id, updated_at desc, id);
create index project_entries_owner on public.project_entries(user_id);
create index project_entries_saved_paper on public.project_entries(saved_paper_id,user_id);
create index project_entries_collection on public.project_entries(collection_id,user_id);

alter table public.research_projects enable row level security;
alter table public.project_entries enable row level security;
revoke all on public.research_projects, public.project_entries from public, anon, authenticated, service_role;
grant select, insert, delete on public.research_projects, public.project_entries to authenticated;
grant update(title, description, archived) on public.research_projects to authenticated;
grant update(title, body, url, due_date, done) on public.project_entries to authenticated;
create policy owner_projects on public.research_projects to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy owner_project_entries on public.project_entries to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create trigger project_version before update on public.research_projects
  for each row execute function public.version_row();
create trigger project_entry_version before update on public.project_entries
  for each row execute function public.version_row();

create function public.duplicate_research_project(source uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare target uuid;
begin
  insert into public.research_projects(title, description)
  select left(title, 193) || ' (copy)', description
  from public.research_projects where id=source and user_id=(select auth.uid())
  returning id into target;
  if target is null then
    raise exception 'Project unavailable' using errcode='42501';
  end if;

  insert into public.project_entries(project_id, kind, title, body, url, saved_paper_id, collection_id, due_date)
  select target, kind, title, body, url, saved_paper_id, collection_id, due_date
  from public.project_entries where project_id=source and user_id=(select auth.uid());
  return target;
end;
$$;
revoke all on function public.duplicate_research_project(uuid) from public, anon, authenticated, service_role;
grant execute on function public.duplicate_research_project(uuid) to authenticated;
