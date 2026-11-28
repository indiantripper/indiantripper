-- Private reader subscriptions. Browser roles cannot read or mutate these tables.
begin;
create table if not exists public.blog_subscribers (
 id uuid primary key default gen_random_uuid(),
 email text not null unique check(length(email)<=254 and email=lower(email)),
 status text not null default 'pending' check(status in ('pending','confirmed','unsubscribed')),
 created_at timestamptz not null default now(), confirmed_at timestamptz, unsubscribed_at timestamptz,
 confirm_hash text, confirm_expires_at timestamptz, last_confirmation_at timestamptz,
 unsubscribe_token text not null unique default replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','')
);
create table if not exists public.blog_subscription_requests (
 client_hash text not null, email_hash text not null, created_at timestamptz not null default now()
);
create index if not exists blog_subscription_requests_time on public.blog_subscription_requests(created_at);
create table if not exists public.blog_subscription_posts (
 post_id text primary key, title text not null, path text not null, excerpt text not null default '',
 published_at timestamptz not null, discovered_at timestamptz not null default now()
);
create table if not exists public.blog_subscription_mail (
 id uuid primary key default gen_random_uuid(), subscriber_id uuid not null references public.blog_subscribers(id),
 kind text not null check(kind in ('confirmation','post')), post_id text references public.blog_subscription_posts(post_id),
 payload jsonb, state text not null default 'queued' check(state in ('queued','sending','sent','failed','skipped')),
 created_at timestamptz not null default now(), next_attempt_at timestamptz not null default now(),
 attempts integer not null default 0, first_attempt_at timestamptz, locked_until timestamptz, lease_token uuid,
 last_error text, sent_at timestamptz,
 unique(subscriber_id,post_id)
);
create index if not exists blog_subscription_mail_due on public.blog_subscription_mail(next_attempt_at) where state in ('queued','sending');
alter table public.blog_subscribers enable row level security;
alter table public.blog_subscription_requests enable row level security;
alter table public.blog_subscription_posts enable row level security;
alter table public.blog_subscription_mail enable row level security;
revoke all on public.blog_subscribers,public.blog_subscription_requests,public.blog_subscription_posts,public.blog_subscription_mail from public,anon,authenticated;
grant all on public.blog_subscribers,public.blog_subscription_requests,public.blog_subscription_posts,public.blog_subscription_mail to service_role;

create or replace function public.request_blog_subscription(p_email text,p_client text,p_email_hash text,p_hash text,p_payload jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare sub public.blog_subscribers; recent integer;
begin
 perform pg_advisory_xact_lock(920261128);
 delete from public.blog_subscription_requests where created_at<now()-interval '1 day';
 select count(*) into recent from public.blog_subscription_requests where created_at>now()-interval '1 hour';
 if recent>=100 or (select count(*) from public.blog_subscription_requests where client_hash=p_client and created_at>now()-interval '1 hour')>=5
 or (select count(*) from public.blog_subscription_requests where email_hash=p_email_hash and created_at>now()-interval '1 day')>=3 then return false; end if;
 insert into public.blog_subscription_requests(client_hash,email_hash) values(p_client,p_email_hash);
 select * into sub from public.blog_subscribers where email=p_email for update;
 if found and (sub.status='confirmed' or sub.last_confirmation_at>now()-interval '15 minutes') then return true; end if;
 insert into public.blog_subscribers(email,confirm_hash,confirm_expires_at,last_confirmation_at)
 values(p_email,p_hash,now()+interval '24 hours',now())
 on conflict(email) do update set status='pending',confirm_hash=p_hash,confirm_expires_at=now()+interval '24 hours',last_confirmation_at=now()
 returning * into sub;
 update public.blog_subscription_mail set state='skipped',last_error='superseded' where subscriber_id=sub.id and kind='confirmation' and state in ('queued','sending');
 insert into public.blog_subscription_mail(subscriber_id,kind,payload) values(sub.id,'confirmation',p_payload);
 return true;
end; $$;
create or replace function public.confirm_blog_subscription(p_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare sub public.blog_subscribers;
begin
 select * into sub from public.blog_subscribers where confirm_hash=p_hash for update;
 if not found or sub.status='unsubscribed' or sub.confirm_expires_at<now() then return false; end if;
 update public.blog_subscribers set status='confirmed',confirmed_at=coalesce(confirmed_at,now()),unsubscribed_at=null where id=sub.id;
 update public.blog_subscription_mail set state='skipped',last_error='confirmed' where subscriber_id=sub.id and kind='confirmation' and state in ('queued','sending');
 return true;
end; $$;
create or replace function public.unsubscribe_blog_reader(p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
declare sub_id uuid;
begin
 update public.blog_subscribers set status='unsubscribed',unsubscribed_at=now(),confirm_hash=null,confirm_expires_at=null where unsubscribe_token=p_token returning id into sub_id;
 if sub_id is null then return false; end if;
 update public.blog_subscription_mail set state='skipped',last_error='unsubscribed' where subscriber_id=sub_id and state in ('queued','sending');
 return true;
end; $$;
create or replace function public.queue_blog_subscription_posts(p_posts jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; added text; total integer:=0; published timestamptz;
begin
 perform pg_advisory_xact_lock(920261129);
 for item in select value from jsonb_array_elements(p_posts) loop
  published:=(item->>'published_at')::timestamptz;
  -- Future dates are not marked seen, so they can be discovered when actually due.
  if published>now() then continue; end if;
  added:=null;
  insert into public.blog_subscription_posts(post_id,title,path,excerpt,published_at)
  values(item->>'id',item->>'title',item->>'path',item->>'excerpt',published) on conflict do nothing returning post_id into added;
  if added is not null and published>now()-interval '7 days' then
   insert into public.blog_subscription_mail(subscriber_id,kind,post_id)
   select id,'post',added from public.blog_subscribers where status='confirmed' and confirmed_at<=published on conflict do nothing;
   total:=total+1;
  end if;
 end loop;
 return total;
end; $$;
create or replace function public.claim_blog_subscription_mail()
returns table(id uuid,lease_token uuid,payload jsonb,kind text,post_id text,email text,unsubscribe_token text,title text,path text,excerpt text)
language plpgsql security definer set search_path='' as $$
declare candidate uuid; token uuid:=gen_random_uuid();
begin
 update public.blog_subscription_mail q set state='skipped',last_error='inactive' from public.blog_subscribers s
 where s.id=q.subscriber_id and q.state in ('queued','sending') and
 ((q.kind='post' and s.status<>'confirmed') or (q.kind='confirmation' and (s.status<>'pending' or s.confirm_expires_at<now())));
 update public.blog_subscription_mail q set state='failed',last_error='retry_window_expired' where q.state in ('queued','sending')
 and (q.attempts>=8 or q.first_attempt_at<now()-interval '23 hours') and (q.locked_until is null or q.locked_until<now());
 select q.id into candidate from public.blog_subscription_mail q where
 ((q.state='queued' and q.next_attempt_at<=now()) or (q.state='sending' and q.locked_until<now())) and q.attempts<8
 order by q.next_attempt_at,q.id limit 1 for update skip locked;
 if candidate is null then return; end if;
 update public.blog_subscription_mail q set state='sending',attempts=q.attempts+1,first_attempt_at=coalesce(q.first_attempt_at,now()),
 locked_until=now()+interval '2 minutes',lease_token=token where q.id=candidate;
 return query select q.id,q.lease_token,q.payload,q.kind,q.post_id,s.email,s.unsubscribe_token,p.title,p.path,p.excerpt
 from public.blog_subscription_mail q join public.blog_subscribers s on s.id=q.subscriber_id
 left join public.blog_subscription_posts p on p.post_id=q.post_id where q.id=candidate;
end; $$;
create or replace function public.prepare_blog_subscription_mail(p_id uuid,p_lease uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 update public.blog_subscription_mail q set payload=case when q.payload ? 'confirmation_token' then p_payload else coalesce(q.payload,p_payload) end where q.id=p_id and q.lease_token=p_lease and q.state='sending' returning q.payload into result;
 return result;
end; $$;
create or replace function public.finish_blog_subscription_mail(p_id uuid,p_lease uuid,p_error text default null,p_skip boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.blog_subscription_mail q set state=case when p_skip then 'skipped' when p_error is null then 'sent' when q.attempts>=8 then 'failed' else 'queued' end,
 sent_at=case when p_error is null and not p_skip then now() else q.sent_at end,last_error=left(p_error,80),locked_until=null,
 next_attempt_at=now()+make_interval(mins=>least(60,(5*power(2,greatest(q.attempts-1,0)))::integer))
 where q.id=p_id and q.lease_token=p_lease and q.state='sending';
end; $$;
-- No public RPC grants, including default PUBLIC execute privileges.
revoke all on function public.request_blog_subscription(text,text,text,text,jsonb),public.confirm_blog_subscription(text),public.unsubscribe_blog_reader(text),public.queue_blog_subscription_posts(jsonb),public.claim_blog_subscription_mail(),public.prepare_blog_subscription_mail(uuid,uuid,jsonb),public.finish_blog_subscription_mail(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.request_blog_subscription(text,text,text,text,jsonb),public.confirm_blog_subscription(text),public.unsubscribe_blog_reader(text),public.queue_blog_subscription_posts(jsonb),public.claim_blog_subscription_mail(),public.prepare_blog_subscription_mail(uuid,uuid,jsonb),public.finish_blog_subscription_mail(uuid,uuid,text,boolean) to service_role;
commit;
