alter table public.reading_progress
  add column paper jsonb check (paper is null or (jsonb_typeof(paper) = 'object' and octet_length(paper::text) <= 250000)),
  add column mode text not null default 'abstract' check (mode in ('abstract','full','pdf')),
  add column pdf_zoom numeric not null default 1.15 check (pdf_zoom between 0.25 and 5),
  add column full_scroll numeric not null default 0 check (full_scroll between 0 and 1),
  add column completed boolean not null default false,
  add column last_opened_at timestamptz,
  add column session_written_at timestamptz;

update public.reading_progress set mode = 'pdf' where page > 0;
create index reading_progress_recent on public.reading_progress(user_id,last_opened_at desc) where last_opened_at is not null;

create function public.save_reading_session(p_id text, p_patch jsonb, p_at timestamptz)
returns void language plpgsql security invoker set search_path = '' as $$
declare keep_history boolean;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_id is null or length(p_id) not between 1 and 600 or p_at is null
     or p_at > now() + interval '5 minutes'
     or jsonb_typeof(p_patch) is distinct from 'object' then raise exception 'Invalid reading session'; end if;
  select history_enabled into keep_history from public.user_preferences where user_id=auth.uid();
  insert into public.reading_progress as current
    (paper_id,paper,mode,page,fraction,pdf_zoom,full_scroll,completed,last_opened_at,session_written_at)
  values (p_id,p_patch->'paper',coalesce(p_patch->>'mode','abstract'),
    coalesce((p_patch->>'page')::int,0),coalesce((p_patch->>'fraction')::numeric,0),
    coalesce((p_patch->>'pdf_zoom')::numeric,1.15),coalesce((p_patch->>'full_scroll')::numeric,0),
    coalesce((p_patch->>'completed')::boolean,false),
    case when keep_history and p_patch->'opened'='true'::jsonb then now() end,p_at)
  on conflict (user_id,paper_id) do update set
    paper=coalesce(excluded.paper,current.paper),
    mode=coalesce(p_patch->>'mode',current.mode),
    page=coalesce((p_patch->>'page')::int,current.page),
    fraction=coalesce((p_patch->>'fraction')::numeric,current.fraction),
    pdf_zoom=coalesce((p_patch->>'pdf_zoom')::numeric,current.pdf_zoom),
    full_scroll=coalesce((p_patch->>'full_scroll')::numeric,current.full_scroll),
    completed=coalesce((p_patch->>'completed')::boolean,current.completed),
    last_opened_at=coalesce(excluded.last_opened_at,current.last_opened_at),
    session_written_at=p_at, updated_at=now()
  where current.session_written_at is null or current.session_written_at < p_at;
end $$;
revoke all on function public.save_reading_session(text,jsonb,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.save_reading_session(text,jsonb,timestamptz) to authenticated;
