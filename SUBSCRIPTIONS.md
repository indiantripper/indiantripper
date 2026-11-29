# Reader email subscriptions

## How readers use it

A small, voluntary form below articles and a footer link lead to `/subscribe/`. Email address only; no account or name required. A reader must confirm by email before receiving new posts. Every email has an unsubscribe link. Confirmation and unsubscribe require an explicit button press; opening a link alone never changes a subscription (mail scanners cannot accidentally confirm it).

The list is private in the existing Supabase project `uyncwplmenormkebmecn`. Open https://supabase.com/dashboard/project/uyncwplmenormkebmecn/editor/17908?schema=public (Table Editor → **blog_subscribers**). Columns include email, status (`pending`, `confirmed`, `unsubscribed`), created_at, confirmed_at and unsubscribed_at. Filter status to confirmed for active readers; the row count gives the active total. Export selected columns as CSV for a spreadsheet. Do not publish exports, private tokens or subscriber addresses in GitHub. Never share the unsubscribe_token or confirm_hash columns.

## Services and cost

Use the existing **free** Supabase, Resend and Cloudflare plans; GitHub Pages continues to host the site. No paid upgrade, paid add-on, or pay-as-you-go is enabled by this implementation. Resend Free currently allows 100 transactional emails/day (UTC) and 3,000/month, shared with comment notifications. At its quota, Resend rejects sends; it does not charge free-plan overages. Delivery retries are bounded; inspect failed outbox entries if limits are reached. Higher volumes require an explicit decision from the owner, never an automatic upgrade.

`stories@updates.indiantripper.in` is the new-post sender. Only the three Resend verification records under `updates.indiantripper.in` were added; existing website/mail DNS is preserved, and email receiving remains off. Verification DNS records are public; the signing key stays with Resend. Open/click tracking is not required for subscription tracking.

## Implementation

- `content/subscriptions.json`: public configuration and rollout flag. Never put a server or sending key here.
- `theme/subscriptions.js`: signup/confirm/unsubscribe interface. Tokens use URL fragments so they are not sent to GitHub Pages or referrers. Local previews never submit or load challenges.
- `supabase/functions/blog-subscriptions/index.ts`: separate endpoint; comment behavior and owner alerts are unchanged. Supabase JWT verification is off for this function because it uses explicit public-key checks plus Turnstile; its private delivery route requires a different protected token.
- `supabase/migrations/202611280001_blog_subscriptions.sql`: private tables and service-only RPCs. RLS is enabled and guest roles have no table or RPC privileges. No public subscriber-list endpoint exists.
- `supabase/check-subscriptions.sql`: transaction-rollback checks of privacy, confirmation, historical/future post exclusion, duplicate delivery, leases, retry and unsubscribe.
- `supabase/schedule-subscriptions.sql`: `blog-reader-emails` cron every 5 minutes. This is the website's delivery worker, not a Codex automation or backup schedule.

Protected Edge Function settings reuse `TURNSTILE_SECRET_KEY` and the existing sending-only `RESEND_API_KEY`. Additional settings are `SUBSCRIPTIONS_FROM` and a random `SUBSCRIPTIONS_WORKER_TOKEN`; the matching token is encrypted in Vault as `blog_subscriptions_worker_token`. Actual secrets never belong in source, chat, local artifacts or SQL snippets. Set them through protected settings/Vault forms.

Signup validates origin, public key, bounded input and Turnstile hostname/action (`subscribe`)/cData (`newsletter`). The database atomically caps 5 requests/client/hour, 3/email/day and 100 globally/hour. Only keyed client/email hashes are retained in temporary abuse receipts; no raw client IP is stored in application tables. The public response never reveals whether an email already subscribes. Supabase and Cloudflare may retain their own service logs.

Confirmation links expire after 24 hours and their hashes are stored on the subscriber record. Duplicate requests are cooled down 15 minutes. A fresh signup after unsubscribing requires a fresh confirmation; an old confirmation link cannot reactivate an unsubscribed address. Unsubscribe cancels pending email jobs.

## Automatic new-post delivery

The builder emits `/subscriptions-posts.json` with the latest 100 published post IDs, titles, paths, original opening excerpts and dates with IST offsets. Private/withdrawn posts are excluded. The initial existing archive was seeded into `blog_subscription_posts` before delivery was enabled, preventing a historical blast. **Do not repeat the initial seed after launching: it would suppress notifications for newly published posts.**

The private worker discovers unseen posts due within the past 7 days and queues one email per confirmed subscriber. It only queues people already confirmed when that new post is discovered; later signups do not receive older posts. Future posts wait until due; edits to an existing ID do not send again. Article text/photos are not copied into emails; they contain the title, original opening words ending in “…”, and the article link. No generated post summary is used. Preserve IDs when editing a post.

The private `blog_subscription_mail` outbox records queued/sending/sent/failed/skipped jobs. It persists the exact email payload and stable Resend idempotency key across retries. Leases prevent simultaneous workers from claiming the same job; retries stop after 8 attempts or 23 hours to stay within the provider's idempotency window. Before sending a post, the worker rechecks that its ID is still in the public manifest. Supabase `sent` means the provider accepted the message; consult Resend for actual delivered/bounced status. Resend's suppression handling applies; bounce status is not automatically copied back into the subscriber table.

## Operating and moving it

To pause new emails, disable `blog-reader-emails` in Supabase Cron; leave comment alerts alone. To hide signup, set enabled false in content/subscriptions.json and publish. Keep `/subscribe/` available while any reader emails remain in circulation so unsubscribe links work.

For a move or backup, privately export blog_subscribers, blog_subscription_posts and blog_subscription_mail; subscriber data is not in a GitHub clone. Never drop the Supabase project until the export is verified. Backups remain manual on the user's prompt.

Validation: Python tests, Node comment/subscription handler tests, actual database rollback checks, responsive UI review, and an owner-only confirmation/new-post/unsubscribe delivery test before rollout. Record completed live checks and dates below; do not infer delivery from a queued job.

## Verified live on 28 November 2026

Sender domain verified in Resend. Free transactional plan confirmed at 100/day and 3,000/month; pay-as-you-go remains off. Supabase organisation and Cloudflare domain remain Free. Existing 378 posts were seeded before activation. Live signup to the approved owner address was stored pending; confirmation and new-post emails both showed Delivered in Resend. The website confirmation changed status to confirmed, and the unsubscribe flow changed it to unsubscribed. The one test subscriber is retained as unsubscribed, with no active test subscription. Guest subscriber-table reads return 401; public-key-only delivery requests return 401. Real database rollback checks passed with no test data retained.

## Owner alerts for new subscribers

The first transition to confirmed queues one owner-only alert with the reader's email and a link to the private subscriber list. Pending signups never notify the owner; repeated confirmation clicks and later re-subscriptions do not duplicate the first-subscriber alert. No owner approval is required. The alert uses the existing protected COMMENTS_NOTIFY_TO recipient and the reader-email sender, with the same retry worker and free-plan allowance. Reader unsubscribe tokens are never included in an owner alert. Reader unsubscription cancels their pending reader emails, while retaining the operational owner notification. The migration does not backfill existing subscribers.

Undated imported Shristi archive pieces are excluded from the newsletter manifest. Future dated posts by Shristi participate normally and include her author credit in the email.
