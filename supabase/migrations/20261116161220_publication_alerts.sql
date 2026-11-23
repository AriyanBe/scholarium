alter table public.user_preferences
  add column citation_alerts boolean not null default false,
  add column publication_alerts boolean not null default false;

create unique index notification_publication_event on public.notifications(user_id,(payload->>'eventKey'))
where kind='publication_alert';

create function public.monitored_publications(after_id uuid default null)
returns table(id uuid, owner uuid, doi text, citations boolean, notices boolean, since timestamptz)
language sql stable security definer set search_path='' as $$
  select saved.id, saved.user_id, substr(saved.paper_id, 5),
    prefs.citation_alerts, prefs.publication_alerts, greatest(saved.created_at, prefs.notifications_since)
  from public.saved_papers saved
  join public.user_preferences prefs on prefs.user_id=saved.user_id
  where (after_id is null or saved.id>after_id)
    and saved.paper_id ~ '^doi:10\.[0-9]{4,9}/[^[:space:]]+$'
    and length(saved.paper_id)<=304
    and prefs.notifications_enabled and (prefs.citation_alerts or prefs.publication_alerts)
  order by saved.id
  limit 100
$$;

create function public.queue_publication_alert(owner uuid, target_doi text, event_key text, event_payload jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare queued uuid;
declare event_type text := event_payload->>'type';
begin
  if event_type is null or not (event_type in ('citation','retraction','correction','expression of concern','reinstatement'))
     or length(coalesce(event_key,'')) not between 1 and 680
     or length(coalesce(target_doi,'')) not between 1 and 300
     or jsonb_typeof(event_payload) is distinct from 'object' or octet_length(event_payload::text)>140000 then
    raise exception 'Invalid publication alert';
  end if;
  insert into public.notifications(user_id,kind,payload)
  select owner,'publication_alert',event_payload || jsonb_build_object('eventKey',event_key,'targetDOI',target_doi)
  where exists(
    select 1 from public.user_preferences prefs
    join public.saved_papers saved on saved.user_id=prefs.user_id
    where prefs.user_id=owner and saved.paper_id='doi:' || target_doi
      and prefs.notifications_enabled
      and (event_type='citation' and prefs.citation_alerts or event_type<>'citation' and prefs.publication_alerts)
  )
  on conflict do nothing returning id into queued;
  return queued is not null;
end
$$;
revoke all on function public.monitored_publications(uuid), public.queue_publication_alert(uuid,text,text,jsonb)
from public,anon,authenticated,service_role;
grant execute on function public.monitored_publications(uuid), public.queue_publication_alert(uuid,text,text,jsonb) to service_role;
