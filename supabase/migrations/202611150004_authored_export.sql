-- A block stops communication and incoming visibility, but does not erase access
-- to the requester's own authored text for export.
drop policy message_read on public.messages;
create policy message_read on public.messages for select to authenticated using(
 sender=auth.uid() or exists(select 1 from public.conversations c where c.id=conversation_id)
);
drop policy share_read on public.shared_items;
create policy share_read on public.shared_items for select to authenticated using(
 sender=auth.uid() or exists(select 1 from public.connections c where c.id=connection_id and auth.uid() in (c.user_a,c.user_b) and public.unblocked(c.user_a,c.user_b))
);
