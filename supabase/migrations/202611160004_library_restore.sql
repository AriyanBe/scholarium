create function public.restore_library_backup(backup jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare owner uuid := auth.uid(); item jsonb; source_id uuid; destination uuid; parent uuid;
  paper_ids jsonb := '{}'::jsonb; collection_ids jsonb := '{}'::jsonb; refs jsonb := '{}'::jsonb;
  requested text; found_ref text; inserted int := 0; row_count int;
  doi_key text; pmid_key text;
begin
  if owner is null then raise exception 'Sign in required'; end if;
  if octet_length(backup::text) > 12000000 or backup->'manifest'->>'format' is distinct from 'researcher-library'
    or backup->'manifest'->>'version' is distinct from '1'
  then raise exception 'Invalid backup'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 673));
  for item in select value from jsonb_array_elements(backup->'saved_papers') loop
    requested := item->>'paper_id';
    doi_key := lower(regexp_replace(trim(item#>>'{metadata,doi}'), '^(https?://(dx\.)?doi\.org/|doi:[[:space:]]*)','','i'));
    pmid_key := ltrim(trim(item#>>'{metadata,pmid}'),'0');
    if doi_key ~ '^10\.[0-9]{4,9}/[^[:space:]]+$' then requested := 'doi:'||doi_key;
    elsif pmid_key ~ '^[0-9]+$' then requested := 'pmid:'||pmid_key; end if;
    select id, paper_id into destination, found_ref from public.saved_papers where user_id=owner and
      (paper_id in (requested,item->>'paper_id') or
       (doi_key is not null and doi_key <> '' and lower(metadata->>'doi')=doi_key) or
       (pmid_key is not null and pmid_key <> '' and ltrim(metadata->>'pmid','0')=pmid_key))
      order by (paper_id=requested) desc, id limit 1;
    if destination is null then
      insert into public.saved_papers(paper_id,metadata,status,favorite,tags,note)
        values(requested,item->'metadata',item->>'status',(item->>'favorite')::boolean,
          array(select jsonb_array_elements_text(item->'tags')),item->>'note')
        on conflict (user_id,paper_id) do nothing returning id,paper_id into destination,found_ref;
      get diagnostics row_count = row_count;
      inserted := inserted + row_count;
      if destination is null then
        select id,paper_id into destination,found_ref from public.saved_papers where user_id=owner and paper_id=requested;
      end if;
    end if;
    paper_ids := paper_ids || jsonb_build_object(item->>'id',destination);
    refs := refs || jsonb_build_object(item->>'paper_id',found_ref);
  end loop;
  for item in select value from jsonb_array_elements(backup->'collections') loop
    source_id := (item->>'id')::uuid;
    parent := (collection_ids->>(item->>'parent_id'))::uuid;
    if item->>'parent_id' is not null and parent is null then raise exception 'Missing parent collection'; end if;
    select id into destination from public.collections where id=source_id and user_id=owner;
    destination := coalesce(destination,md5(owner::text||':collection:'||source_id::text)::uuid);
    insert into public.collections(id,name,parent_id) values(destination,item->>'name',parent)
      on conflict (id) do nothing;
    collection_ids := collection_ids || jsonb_build_object(source_id::text,destination);
  end loop;
  insert into public.collection_items(collection_id,saved_paper_id)
    select (collection_ids->>(value->>'collection_id'))::uuid,(paper_ids->>(value->>'saved_paper_id'))::uuid
    from jsonb_array_elements(backup->'collection_items') on conflict(collection_id,saved_paper_id) do nothing;
  for item in select value from jsonb_array_elements(backup->'annotations') loop
    source_id := (item->>'id')::uuid;
    found_ref := coalesce(refs->>(item->>'paper_id'),item->>'paper_id');
    select id into destination from public.annotations where id=source_id and user_id=owner;
    insert into public.annotations(id,paper_id,page,kind,text,bounds)
      values(coalesce(destination,md5(owner::text||':annotation:'||source_id::text)::uuid),
        found_ref,(item->>'page')::int,item->>'kind',item->>'text',nullif(item->'bounds','null'::jsonb))
      on conflict(id) do nothing;
  end loop;
  insert into public.reading_progress(paper_id,paper,page,fraction,mode,pdf_zoom,full_scroll,completed,last_opened_at,updated_at)
    select coalesce(refs->>(value->>'paper_id'),value->>'paper_id'),nullif(value->'paper','null'::jsonb),
      (value->>'page')::int,(value->>'fraction')::numeric,value->>'mode',(value->>'pdf_zoom')::numeric,
      (value->>'full_scroll')::numeric,(value->>'completed')::boolean,
      case when (select history_enabled from public.user_preferences where user_id=owner)
        then (value->>'last_opened_at')::timestamptz end,(value->>'updated_at')::timestamptz
    from jsonb_array_elements(backup->'reading_progress') on conflict(user_id,paper_id) do nothing;
  return jsonb_build_object('added',inserted,'duplicates',jsonb_array_length(backup->'saved_papers')-inserted);
end $$;
revoke all on function public.restore_library_backup(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.restore_library_backup(jsonb) to authenticated;
