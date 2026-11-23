alter table public.user_preferences add column notifications_since timestamptz;
update public.user_preferences set notifications_since=now() where notifications_enabled;
create function public.notification_opt_in() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    new.notifications_since := case when new.notifications_enabled then now() end;
  elsif old.notifications_enabled is distinct from new.notifications_enabled then
    new.notifications_since := case when new.notifications_enabled then now() end;
  else
    new.notifications_since := old.notifications_since;
  end if;
  return new;
end $$;
revoke all on function public.notification_opt_in() from public,anon,authenticated,service_role;
create trigger notification_opt_in before insert or update on public.user_preferences
for each row execute function public.notification_opt_in();

alter table public.notifications add column paper_keys text[] not null default '{}';
create index notifications_unread on public.notifications(user_id,created_at desc) where read_at is null;
create index notifications_paper_keys on public.notifications using gin(paper_keys) where kind='new_paper';
drop policy if exists owner_all on public.notifications;
revoke all on public.notifications from public,anon,authenticated,service_role;
grant select,update(read_at) on public.notifications to authenticated;
create policy owner_marks_read on public.notifications for update to authenticated
using (user_id=auth.uid()) with check (user_id=auth.uid());

revoke all on public.user_preferences,public.saved_searches,public.research_follows from service_role;
grant select(user_id,notifications_enabled,notifications_since) on public.user_preferences to service_role;
grant select(id,user_id,kind,provider_id,label,created_at) on public.research_follows to service_role;
grant select(id,user_id,name,query,created_at) on public.saved_searches to service_role;

create function public.queue_paper_notification(owner uuid, keys text[], snapshot jsonb, reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare previous_id uuid;
begin
  if array_length(keys,1) is null or array_length(keys,1)>5
     or exists(select 1 from unnest(keys) k where k is null or length(k) not between 1 and 600)
     or jsonb_typeof(snapshot) is distinct from 'object' or octet_length(snapshot::text)>180000
     or reason is null or length(reason) not between 1 and 600 then raise exception 'Invalid notification'; end if;
  if not exists(select 1 from public.user_preferences where user_id=owner and notifications_enabled)
    then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text,816));
  select id into previous_id from public.notifications
    where user_id=owner and kind='new_paper' and paper_keys && keys order by created_at limit 1;
  if previous_id is not null then
    update public.notifications n set paper_keys=array(
      select distinct key from unnest(n.paper_keys || keys) key order by key limit 20
    ) where n.id=previous_id;
    return false;
  end if;
  insert into public.notifications(user_id,kind,payload,paper_keys)
    values(owner,'new_paper',jsonb_build_object('paper',snapshot,'reason',reason),keys);
  return true;
end $$;
revoke all on function public.queue_paper_notification(uuid,text[],jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.queue_paper_notification(uuid,text[],jsonb,text) to service_role;
