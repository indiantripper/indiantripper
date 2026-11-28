-- Enable only after sender verification, historical-post seed, protected settings and delivery test.
-- No credentials are stored in this source file.
do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='blog_subscriptions_worker_token' and length(decrypted_secret)>=32) then raise exception 'Set subscription worker token in Vault first'; end if;
end $$;
select cron.schedule('blog-reader-emails','*/5 * * * *',$job$
 select net.http_post(
 url:='https://uyncwplmenormkebmecn.supabase.co/functions/v1/blog-subscriptions?task=deliver',
 headers:=jsonb_build_object('Content-Type','application/json','x-subscriptions-worker-token',
 (select decrypted_secret from vault.decrypted_secrets where name='blog_subscriptions_worker_token')),
 body:='{}'::jsonb,timeout_milliseconds:=55000);
$job$);
