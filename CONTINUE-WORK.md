# Continue working on Time Turner

This file is the handover for a fresh editor or AI chat. Read it with `README.md` and `BACKLOG.md` before editing.

## Where the blog lives

- Website: https://indiantripper.in/
- Complete public source and web-sized images: https://github.com/indiantripper/indiantripper
- Main working copy on Harsh's Mac: `/Users/harshsingh/Documents/indiantripper-migration/site`
- GitHub Pages publishes the built site. Cloudflare manages DNS; Hostinger is the registrar.
- Browser editor: https://indiantripper.in/admin/ (Pages CMS).
- Original migration backups and private material are outside the public repo, in the sibling `backup/` and `private/` directories on this Mac. They do not come with a GitHub clone. Do not upload them to the public repo.
- Earlier visual prototypes and some full-size generated artwork are in `/Users/harshsingh/.codex/visualizations/2026/11/16/01a1e2f7-2b1a-70f0-9e46-a726dca12a76`. Published web images are already in the repo; these review files are not required to build the blog.

## Another ChatGPT/Codex account on this Mac

Open the existing blog folder in the app, then ask the new chat to read this file, `README.md` and `BACKLOG.md`. The files are ordinary files on the Mac; use the folder as the project context. Connect or sign in to GitHub with an account that can write to this repository before publishing. This handover supplies the project context without needing the earlier chat.

## Another Mac or computer

Clone `https://github.com/indiantripper/indiantripper.git`, then open the cloned folder. All public posts, historic comments, site settings, theme, web images and publishing workflow come with it. New live comments are in Supabase and need a separate private export/backup; read `COMMENTS.md`. A different GitHub account must be invited as a collaborator to publish to the same repo; a different ChatGPT account alone does not grant GitHub access. Keep the existing repo and domain; a fork is not needed for continuing this site.

For writing only, use the browser editor from any device with the authorised GitHub login. Saving publishes immediately after the deployment completes. No drafts workflow is configured.

## Source map and local checks

- `content/posts/`: post text, metadata and category memberships.
- `content/comments/`: historic comments; keep IDs and threads intact.
- `content/categories.json`: English thread labels, ordered by post count at build time.
- `content/start-here.json`: curated Favourites groups.
- `content/share-links.json`: stable short share slugs by post ID. Individual posts can also set `share_slug`.
- `content/share-cards.json`: source copy for the five typographic share cards. Rendered JPEGs live in `static/images/share/cards/`; the optional macOS tool `tools/render-share-cards.swift` regenerates them.
- `static/images/`: portable public images served at `/images/...`.
- `theme/`, `build.py`: layout, behaviour and builder.
- `.pages.yml`: browser editor configuration.
- `.github/workflows/publish.yml`: automatic build and publication on pushes to `main`.
- `docs/`: generated output. Do not edit or commit it for normal updates.

Create a Python virtual environment and install `requirements.txt`, then run:

```
python -m unittest discover -s tests -v
python build.py
```

To preview: `python build.py --serve`. Commit the source changes and push to `main`; check the Publish blog run and the live changed pages. Pull the latest changes before editing, especially if the browser editor has been used. Build failure leaves the last successful deployment live.

## Editorial decisions to preserve

- Title: Time Turner. Subtitle: Stories from my life 🌱. Inspired by Harry Potter; earlier domain magicalharsh.com.
- Compact desktop/mobile header; light/dark appearance and a single Aa button cycling Small, Normal and Large text.
- Navigation uses Favourites, Threads and Through the years. No large introductory hero or Harsh's notebook block.
- Only categories, English names; no tags UI. Stable legacy category slugs remain.
- Preserve original post URLs, post text and all historical comments except posts explicitly withdrawn from the website. New guest comments are explicitly authorised and require owner approval before publication; follow `COMMENTS.md`. Keep no empty-comments section.
- Three formerly password-protected posts are deliberately code-only (`status: private`): IDs 165 (Sorry ....), 181 (That girl ....), and 3593 (Is it falling apart or moving on ????). Keep their source and comments in GitHub, but do not publish them, list them, or recreate their website pages. The user explicitly accepts that the public repository exposes these sources. The builder excludes non-published status from all generated output.
- Short `/read/.../` links serve the complete article with the original address canonical. Share controls use the short link; old links and archive entries stay intact.
- Link previews: when a post's share image is heavier than 200 KB, `build.py` (`social_card`) writes a smaller copy to `/images/share/auto/` in the built site and points `og:image` at it, because WhatsApp drops heavy preview images. Nothing to do per post; needs Pillow from `requirements.txt`.
- `share_image` is an optional sharing-only override. Title cards should not become in-article illustrations or thumbnails. `image` and the first local post photo remain normal cover/thumbnail choices.
- The approved प्रेत आत्माएं mosquito-net illustration is in the post and used in sharing. अंतिम ऋण has an approved Kumbhakarna/Vibhishana illustration.
- वक्त now has an illustration of personified Time trapped in a spreadsheet cell, used in the article and sharing. The earlier वक्त title card is retained as an unused fallback asset.
- लगभग सब वैसा ही है has the user-supplied Bhakti Park photograph, and महाकाली has a newly requested devotional battle illustration. Both are used in the article and sharing.
- Do not publish the deferred किताबें और दोस्ती or रात illustration experiments. No realistic invented likeness of Harsh.
- Ignore Kalsubai photo recovery until a new instruction. Other image gaps and link-recovery reports are under `reports/`.
- No messages, email, external accounts or DNS changes are needed for routine blog updates.

## Remaining priorities

See `BACKLOG.md`. The ordered अंतर्द्वंद series and email follow are complete. Further archive resurfacing, optional WhatsApp follow, image recovery and editorial proofreading remain separate tasks. Do not rewrite historical prose just because external feedback recommends it. New moderated comments have now been explicitly requested; consult `COMMENTS.md` for rollout status.

## Article images

Never open a new article body with a photo. Begin with prose. Cover photos belong in front matter for listings and sharing; place in-article photos only after paragraphs. Keep real event photos intact and distinguish multi-race albums from photos of the particular race described.

Comment approval email alerts are enabled and delivery-tested as of 24 November 2026. See `COMMENTS.md` for protected configuration, the private outbox and automatic retry job. The old `comment-alerts-in-progress` folder is a superseded snapshot, not source to copy over production.

## Removed quote diary

The user requested complete removal of Underlined on 26 November 2026. Do not restore its page, assets or About link without a new request. The original Goodreads import and local preview remain on this Mac at `/Users/harshsingh/Documents/ChatGPT/GG/underlined-preview/`.

## Story series

`content/series.json` defines chapter order by permanent post ID. अंतर्द्वंद is `/series/antardwand/`, with IDs 4176, 4179, 4181, 4183 in that order. Chapters retain their original addresses, text and comments; the builder adds series context and ordered adjacent-chapter links. Poems & Stories links to the series page. Future series must reference published, unique chapter IDs. Curated related-post suggestions and reader email signup are enabled; see SUBSCRIPTIONS.md. Comment backups are manual on the user’s prompt (planned weekly), not scheduled.

## Related posts and reader email

Collections were removed at the user’s request on 28 November; do not restore them until requested. `content/related-posts.json` defines up to two connected suggestions on selected posts; series chapters retain their ordered reading path. Archive listings no longer show “The pages” or a language selector, as requested.

Reader email setup and subscriber tracking are documented in `SUBSCRIPTIONS.md`. Subscribers are private Supabase data, never GitHub content. Keep everything on free plans; never enable a paid upgrade or overages without a new explicit request.

## Preview copy

Use the author's own opening words with an ellipsis for Favourites, the rotating homepage favourite and reader emails. Do not add AI-written post summaries or notes. `opening_excerpt()` extracts directly from article content and skips figures/captions; Favourites stores only the chosen IDs. Preserve article bodies.

Favourites show at most two visual lines and only number/year metadata (no Hindi/English label). First confirmed subscriptions also queue an owner email alert; no subscriber approval is needed. See SUBSCRIPTIONS.md.

## By Shristi: original past writing

All 77 pieces from the user-provided Musings PDF are published under `/shristi/`, preserving the author's original four sections and order: Snippets (34), Poems (21), Tribute (17), Travel (5). Source files are in `content/posts/shristi/`. `content/shristi-archive.json` records permanent IDs, paths, original page ranges and exact-text hashes. Original inline artwork is in `static/images/shristi/musings/`. The private PDF itself is not uploaded.

The user explicitly requires **no editing** of these pieces. Preserve their original titles, wording, punctuation and verse breaks, including apparent errors. Whitespace reflow for prose and original inline artwork extraction are presentation only; independent extraction checks matched all 77 texts. Do not add generated summaries, biographies or illustrations.

Imported past writing has `author: Shristi`, `undated: true`, no date, and date-free addresses. Never invent dates, include these pieces in chronological years/RSS/new-post email, or announce them as 77 new posts. Her section metadata is `shristi_section`; the four original groups belong within her page, separate from the main thread taxonomy. About and the footer link to By Shristi; no extra main-menu item.

Public search covers full article text and authors across both writers, including the undated archive. Future dated posts use the ordinary editor and main homepage/threads/year/RSS/email flow; select **Author → Shristi** and normal date/category. An optional Shristi section groups them on her page. Archive bylines and author notes must credit her, never reuse Harsh's biography. Inline PDF emoji images must not become cover/share thumbnails.
