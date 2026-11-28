begin;
do $$
declare sid uuid; result boolean; rows integer; lease uuid; mail_id uuid;
begin
 if has_table_privilege('anon','public.blog_subscribers','select') or has_table_privilege('authenticated','public.blog_subscribers','select') then raise exception 'subscriber list is public'; end if;
 if has_function_privilege('anon','public.request_blog_subscription(text,text,text,text,jsonb)','execute') then raise exception 'public RPC privilege'; end if;
 if not (select relrowsecurity from pg_class where oid='public.blog_subscribers'::regclass) then raise exception 'RLS disabled'; end if;
 result:=public.request_blog_subscription('database-test@example.invalid','test-client','test-email',repeat('a',64),jsonb_build_object('confirmation_token',repeat('b',64)));
 if not result then raise exception 'signup failed'; end if;
 select id into sid from public.blog_subscribers where email='database-test@example.invalid';
 if (select status from public.blog_subscribers where id=sid)<>'pending' then raise exception 'not pending'; end if;
 if public.confirm_blog_subscription(repeat('c',64)) then raise exception 'bad token accepted'; end if;
 if not public.confirm_blog_subscription(repeat('a',64)) then raise exception 'confirmation failed'; end if;
 if (select count(*) from public.blog_subscription_mail where subscriber_id=sid and kind='owner_alert')<>1 then raise exception 'owner alert not queued'; end if;
 perform public.confirm_blog_subscription(repeat('a',64));
 if (select count(*) from public.blog_subscription_mail where subscriber_id=sid and kind='owner_alert')<>1 then raise exception 'duplicate owner alert'; end if;
 -- A newly discovered future post must not be marked seen or mailed early.
 perform public.queue_blog_subscription_posts(jsonb_build_array(jsonb_build_object('id','future-test','title','Future','path','/future/','excerpt','test','published_at',now()+interval '1 day')));
 if exists(select 1 from public.blog_subscription_posts where post_id='future-test') then raise exception 'future post marked seen'; end if;
 -- A newly published post may have a date earlier today; existing readers still receive it.
 perform public.queue_blog_subscription_posts(jsonb_build_array(jsonb_build_object('id','backdated-test','title','New today','path','/new-today/','excerpt','test','published_at',now()-interval '1 hour')));
 if not exists(select 1 from public.blog_subscription_mail where subscriber_id=sid and post_id='backdated-test') then raise exception 'backdated new post missed'; end if;
 -- A historical post is recorded but never sent to a new subscriber.
 perform public.queue_blog_subscription_posts(jsonb_build_array(jsonb_build_object('id','old-test','title','Old','path','/old/','excerpt','test','published_at',now()-interval '10 days')));
 if exists(select 1 from public.blog_subscription_mail where post_id='old-test') then raise exception 'historical broadcast'; end if;
 perform public.queue_blog_subscription_posts(jsonb_build_array(jsonb_build_object('id','new-test','title','New','path','/new/','excerpt','test','published_at',now())));
 perform public.queue_blog_subscription_posts(jsonb_build_array(jsonb_build_object('id','new-test','title','New','path','/new/','excerpt','test','published_at',now())));
 if (select count(*) from public.blog_subscription_mail where subscriber_id=sid and post_id='new-test')<>1 then raise exception 'duplicate new-post mail'; end if;
 select id,lease_token into mail_id,lease from public.claim_blog_subscription_mail();
 if mail_id is null then raise exception 'claim failed'; end if;
 perform public.finish_blog_subscription_mail(mail_id,gen_random_uuid());
 if (select state from public.blog_subscription_mail where id=mail_id)<>'sending' then raise exception 'wrong lease accepted'; end if;
 perform public.finish_blog_subscription_mail(mail_id,lease,'provider_http_429');
 if (select state from public.blog_subscription_mail where id=mail_id)<>'queued' then raise exception 'retry lost'; end if;
 result:=public.unsubscribe_blog_reader((select unsubscribe_token from public.blog_subscribers where id=sid));
 if not result or (select status from public.blog_subscribers where id=sid)<>'unsubscribed' then raise exception 'unsubscribe failed'; end if;
 if public.confirm_blog_subscription(repeat('a',64)) then raise exception 'old link re-subscribed'; end if;
 if exists(select 1 from public.blog_subscription_mail where subscriber_id=sid and kind<>'owner_alert' and state in ('queued','sending')) then raise exception 'mail after unsubscribe'; end if;
end $$;
rollback;
select 'Privacy, confirmation, future/historical posts, duplicate delivery, leases, retries and unsubscribe checks passed; test data rolled back.' as result;
