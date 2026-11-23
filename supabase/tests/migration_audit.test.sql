begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_catalog;
select no_plan();

-- Exact table ACLs matter: RLS cannot protect TRUNCATE, REFERENCES or TRIGGER.
create temporary table expected_access(name text primary key, client text[], server boolean default false);
insert into expected_access(name,client,server) values
 ('profiles',array['SELECT','UPDATE'],false),
 ('user_preferences',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('institutions',array['SELECT'],false),('journals',array['SELECT'],false),
 ('authors',array['SELECT'],false),('papers',array['SELECT'],true),
 ('paper_authors',array['SELECT'],false),('paper_sources',array['SELECT'],true),
 ('paper_identifiers',array['SELECT'],false),('paper_access_links',array['SELECT'],false),
 ('research_topics',array['SELECT'],false),('paper_topics',array['SELECT'],false),
 ('institutional_connections',array['SELECT'],false),
 ('journal_follows',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('author_follows',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('saved_papers',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('collections',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('collection_items',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('annotations',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('reading_progress',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('saved_searches',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('notifications',array['SELECT'],false),
 ('external_integrations',array[]::text[],true),('sync_jobs',array[]::text[],false),
 ('audit_events',array[]::text[],false),
 ('blocks',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('reports',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('connection_requests',array['SELECT','INSERT','DELETE'],false),
 ('connections',array['SELECT','DELETE'],false),('conversations',array['SELECT'],false),
 ('messages',array['SELECT'],false),('shared_items',array['SELECT','INSERT'],false),
 ('ingestion_jobs',array[]::text[],true),
 ('research_follows',array['SELECT','INSERT','UPDATE','DELETE'],false),
 ('research_projects',array['SELECT','INSERT','DELETE'],false),
 ('project_entries',array['SELECT','INSERT','DELETE'],false),
 ('project_members',array['SELECT'],false),
 ('project_shared_items',array['SELECT','DELETE'],false),
 ('project_highlight_comments',array['SELECT','DELETE'],false);
select is((select count(*)::integer from pg_tables where schemaname='public'),39,'All 39 application tables inventoried');
select ok(c.relrowsecurity,name || ': RLS enabled') from expected_access e join pg_class c on c.oid=('public.'||e.name)::regclass order by name;
select ok(not has_table_privilege('anon','public.'||name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),name||': no anonymous privileges') from expected_access order by name;
select ok(has_table_privilege('authenticated','public.'||name,p)= (p=any(client)),name||': authenticated '||p)
 from expected_access cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p order by name,p;
select ok(has_table_privilege('service_role','public.'||name,p)=(server and p=any(array['SELECT','INSERT','UPDATE','DELETE'])),name||': service_role '||p)
 from expected_access cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p order by name,p;
select ok(not has_function_privilege('anon',p.oid,'EXECUTE'),p.proname||': anonymous RPC denied') from pg_proc p where pronamespace='public'::regnamespace;
select ok(has_function_privilege('service_role',p.oid,'EXECUTE')=(p.proname in ('queue_paper_notification','monitored_publications','queue_publication_alert')),p.proname||': service execution is limited to notification worker routines') from pg_proc p where pronamespace='public'::regnamespace;
select ok(p.proconfig @> array['search_path=""'],p.proname||': fixed empty search_path') from pg_proc p where pronamespace='public'::regnamespace;
select ok(has_function_privilege('authenticated',p.oid,'EXECUTE')=(p.prorettype<>'trigger'::regtype and p.proname not in ('queue_paper_notification','monitored_publications','queue_publication_alert')),p.proname||': client execution matches RPC or trigger purpose') from pg_proc p where pronamespace='public'::regnamespace;
select ok(p.prosecdef=(p.proname not in ('version_row','save_library_item','validate_collection_parent','save_reading_session','restore_library_backup','notification_opt_in','duplicate_research_project','profile_onboarding_status')),p.proname||': definer privilege limited to intended routines') from pg_proc p where pronamespace='public'::regnamespace;
select ok(not has_table_privilege('authenticated','researcher_private.profile_onboarding','SELECT,INSERT,UPDATE,DELETE'),'Onboarding acknowledgements cannot be read or forged directly');
select ok(not has_function_privilege('authenticated','researcher_private.send_message(uuid,text,text)','EXECUTE'),'The original messaging implementation cannot bypass onboarding');
select ok(has_column_privilege('authenticated','public.research_projects','title','UPDATE') and not has_column_privilege('authenticated','public.research_projects','user_id','UPDATE'),'Project ownership cannot be rewritten directly');
select ok(has_column_privilege('authenticated','public.project_entries','done','UPDATE') and not has_column_privilege('authenticated','public.project_entries','project_id','UPDATE'),'Project entries cannot be moved by update');
select ok(has_column_privilege('authenticated','public.notifications','read_at','UPDATE') and not has_column_privilege('authenticated','public.notifications','payload','UPDATE'),'Only notification read status is writable');
select ok(has_column_privilege('service_role','public.user_preferences','notifications_enabled','SELECT') and not has_column_privilege('service_role','public.user_preferences','interests','SELECT'),'Worker reads only preference columns needed for alerts');
select ok(not exists(select 1 from pg_constraint where connamespace='public'::regnamespace and not convalidated),'All constraints validated');
select ok(not exists(select 1 from pg_constraint f where f.contype='f' and f.connamespace='public'::regnamespace and not exists(select 1 from pg_index i where i.indrelid=f.conrelid and i.indisvalid and i.indpred is null and i.indkey[0]=f.conkey[1])),'Every FK has an index beginning with its referencing column');

insert into auth.users(id) values('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002'),('10000000-0000-4000-8000-000000000003');
insert into public.external_integrations(user_id,provider,external_user_id,ciphertext) values('10000000-0000-4000-8000-000000000001','zotero','fixture','not-a-real-key');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select complete_profile_onboarding('Bob',array['Biology'],true);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select complete_profile_onboarding('Third researcher',array['Biology'],true);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select is(profile_onboarding_status()->>'complete','false','New users must complete profile');
select throws_ok($$select pending_project_invitations()$$,'42501',null,'Privileged collaboration RPC requires completion');
select complete_profile_onboarding('Alice',array['Biology'],true);
select is((select count(*)::integer from profiles),1,'Private profiles visible only to owner');
select throws_ok('truncate public.saved_papers','42501',null,'Authenticated cannot truncate private library');
select throws_ok('select * from public.external_integrations','42501',null,'Zotero ciphertext denied');
select throws_ok($$insert into saved_papers(user_id,paper_id,metadata) values('10000000-0000-4000-8000-000000000002','spoof','{}')$$,'42501',null,'Cannot insert another user library record');
insert into saved_papers(paper_id,metadata) values('test-paper','{"id":"test-paper"}');
insert into collections(id,name) values('30000000-0000-4000-8000-000000000001','Parent');
insert into collections(id,name,parent_id) values('30000000-0000-4000-8000-000000000002','Child','30000000-0000-4000-8000-000000000001');
select throws_ok($$update collections set parent_id='30000000-0000-4000-8000-000000000002' where id='30000000-0000-4000-8000-000000000001'$$,'23514','Collection hierarchy cannot contain a cycle','Collection ancestor cycles rejected');
insert into annotations(paper_id,page,kind,text) values('test-paper',0,'note','Private note');
insert into reading_progress(paper_id,fraction) values('test-paper',0.5);
insert into research_follows(kind,provider_id,label) values('author','A1','Test author');
update profiles set visibility='discoverable' where id=auth.uid();
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select is((select count(*)::integer from saved_papers),0,'Other user cannot read library');
select is((select count(*)::integer from annotations),0,'Other user cannot read notes');
select is((select count(*)::integer from reading_progress),0,'Other user cannot read progress');
select is((select count(*)::integer from research_follows),0,'Other user cannot read follows');
select is((select count(*)::integer from profiles),2,'Discoverable profile visible, third private profile hidden');
select throws_ok($$select send_message('10000000-0000-4000-8000-000000000001','unaccepted')$$,'42501',null,'Unaccepted messaging denied');
insert into connection_requests(id,sender,recipient,created_at) values('20000000-0000-4000-8000-000000000001',auth.uid(),'10000000-0000-4000-8000-000000000001','2000-01-01');
select ok((select created_at=now() from connection_requests limit 1),'Request timestamp cannot evade rate limit');
select throws_ok($$insert into research_follows(kind,provider_id,label) values('author','S1','bad type')$$,'23514',null,'Follow kind matches identifier');
select throws_ok($$insert into reading_progress(paper_id,fraction) values('bad',1.1)$$,'23514',null,'Progress cannot exceed 100 percent');
select throws_ok($$select accept_connection('20000000-0000-4000-8000-000000000001')$$,'42501',null,'Sender cannot accept own request');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select accept_connection('20000000-0000-4000-8000-000000000001');
select send_research_message('10000000-0000-4000-8000-000000000002','Private message','{"id":"test-paper","title":"Test only"}');
select throws_ok($$select send_message('10000000-0000-4000-8000-000000000002',null)$$,'P0001','Invalid message','Null message body rejected explicitly');
select throws_ok($$select send_research_message('10000000-0000-4000-8000-000000000002','Bad snapshot','{"id":{},"title":[]}'::jsonb)$$,'P0001','Invalid paper reference','Malformed snapshot rejected');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select is((select count(*)::integer from messages),1,'Recipient sees accepted shared paper');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select is((select count(*)::integer from messages),0,'Third user cannot read messages');
select ok(not connected('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'),'Relationship helper is not a graph oracle');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
insert into blocks(blocked_id) values('10000000-0000-4000-8000-000000000001');
select is((select count(*)::integer from messages),0,'Blocking hides incoming messages');
select is((select count(*)::integer from profiles),1,'Blocking hides discoverable profile');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select is((select count(*)::integer from messages),1,'Author retains own text for export after block');
select throws_ok($$select send_message('10000000-0000-4000-8000-000000000002','blocked')$$,'42501',null,'Block prevents further messages');
reset role;
select is((select count(*)::integer from audit_events where user_id='10000000-0000-4000-8000-000000000002' and action='connection_request'),1,'Accepted request retains rate-limit history');
insert into audit_events(user_id,action) select '10000000-0000-4000-8000-000000000001','connection_request' from generate_series(1,20);
set local role authenticated;
select throws_ok($$insert into connection_requests(sender,recipient) values(auth.uid(),'10000000-0000-4000-8000-000000000003')$$,'P0001','Daily connection request limit reached','Daily rate limit uses non-client-deletable history');
select throws_ok($$delete from audit_events$$,'42501',null,'Clients cannot erase rate-limit history');
reset role;
delete from auth.users where id='10000000-0000-4000-8000-000000000001';
select is((select count(*)::integer from saved_papers where paper_id='test-paper'),0,'User deletion cascades library');
select is((select count(*)::integer from external_integrations where external_user_id='fixture'),0,'User deletion cascades integration ciphertext');
select * from finish();
rollback;
