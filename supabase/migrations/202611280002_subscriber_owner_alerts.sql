-- Queue one private owner alert when a reader first confirms. No historical backfill.
begin;
alter table public.blog_subscription_mail drop constraint blog_subscription_mail_kind_check;
alter table public.blog_subscription_mail add constraint blog_subscription_mail_kind_check check(kind in ('confirmation','post','owner_alert'));
create unique index if not exists blog_subscription_owner_alert_once on public.blog_subscription_mail(subscriber_id) where kind='owner_alert';
create or replace function public.queue_blog_subscriber_owner_alert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='confirmed' and old.status is distinct from 'confirmed' then
  insert into public.blog_subscription_mail(subscriber_id,kind) values(new.id,'owner_alert') on conflict do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.queue_blog_subscriber_owner_alert() from public,anon,authenticated;
create trigger blog_subscriber_confirmed_alert after update of status on public.blog_subscribers
for each row execute function public.queue_blog_subscriber_owner_alert();
create or replace function public.unsubscribe_blog_reader(p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
declare sub_id uuid;
begin
 update public.blog_subscribers set status='unsubscribed',unsubscribed_at=now(),confirm_hash=null,confirm_expires_at=null where unsubscribe_token=p_token returning id into sub_id;
 if sub_id is null then return false; end if;
 update public.blog_subscription_mail set state='skipped',last_error='unsubscribed' where subscriber_id=sub_id and kind<>'owner_alert' and state in ('queued','sending');
 return true;
end; $$;
commit;
