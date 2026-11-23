create function public.save_library_item(paper jsonb, expected_revision integer, reading_status text default 'to_read', tags text[] default '{}', note text default '')
returns public.saved_papers language plpgsql security invoker set search_path='' as $$
declare saved public.saved_papers;
begin
 if auth.uid() is null or paper->>'id' is null then raise exception 'Sign in and provide a paper' using errcode='42501'; end if;
 if expected_revision=0 then
  insert into public.saved_papers(user_id,paper_id,metadata,status,tags,note)
  values(auth.uid(),paper->>'id',paper,reading_status,tags,note)
  on conflict(user_id,paper_id) do nothing returning * into saved;
 else
  update public.saved_papers set metadata=paper,status=reading_status,tags=save_library_item.tags,note=save_library_item.note,revision=expected_revision
  where user_id=auth.uid() and paper_id=paper->>'id' and revision=expected_revision returning * into saved;
 end if;
 if saved.id is null then raise exception 'Library conflict: refresh and review the server version before retrying' using errcode='40001'; end if;
 return saved;
end $$;
revoke all on function public.save_library_item(jsonb,integer,text,text[],text) from public,anon,service_role;
grant execute on function public.save_library_item(jsonb,integer,text,text[],text) to authenticated;
