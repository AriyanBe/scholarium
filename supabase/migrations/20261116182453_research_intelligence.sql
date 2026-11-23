-- Private artifacts use the existing project-entry owner key, RLS, and project duplication.
alter table public.project_entries
  drop constraint project_entries_kind_check,
  drop constraint project_entries_body_check,
  add constraint project_entries_kind_check
    check (kind in ('paper','collection','question','note','figure','dataset','code','task','milestone','graph','comparison')),
  add constraint project_entries_body_check
    check (
      case when kind in ('graph','comparison') then
        octet_length(body) <= 192000
        and jsonb_typeof(body::jsonb) = 'object'
        and coalesce(body::jsonb->>'kind', '') = kind
        and coalesce(body::jsonb->>'version', '') = '1'
      else length(body) <= 12000
      end
    );
create index project_research_artifacts_recent
  on public.project_entries(project_id,created_at desc,id) where kind in ('graph','comparison');
