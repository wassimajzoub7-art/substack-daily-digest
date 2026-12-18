---
name: substack-digest
description: >-
  Set up and run a daily (24h) or weekly (7d) Substack newsletter digest from
  any connected email inbox (Gmail, Outlook, Apple Mail, or any email
  connector/MCP). Guides first-time setup directly in chat, filters out
  receipts, welcome emails, login codes, comment replies, and platform promos,
  flags paywalled previews, and emails a scannable digest (plus optional
  opt-in audio podcast) to the user's own inbox.
---

# Substack Digest (Daily & Weekly)

Read Substack newsletter posts received in the user's connected email inbox
over the last 24 hours (daily) or 7 days (weekly), filter out transactional
and social noise, and send a single scannable digest email to the user's own
address.

## First-Run Conversational Setup (In-App, No Terminal Required)

When the user asks to **set up**, **configure**, or **schedule** their Substack
digest for the first time, walk them through setup right inside the chat with
4 short questions (skip any they already answered):

1. **Cadence & time:** Daily (every evening, e.g. 7:00 PM) or Weekly (e.g.
   Sunday 7:00 PM), plus their timezone.
2. **VIP or excluded publications (optional):** Any favorite writers to pin at
   the top, or noisy newsletters to skip.
3. **Inbox cleanup (optional):** Keep processed newsletters untouched (default),
   or label (`Substack-Digested`) and archive them out of the Inbox.
4. **Optional audio briefing (opt-in, off by default):** Written email only
   (default), or attach a 2 to 4 minute solo or two-host audio briefing (needs
   `GEMINI_API_KEY` or `OPENAI_API_KEY` when using the local MCP server).

Save their choices:
- If the bundled MCP server (`substack-daily-digest-gmail`) is connected, call
  `substack_save_config` with their choices and return the generated schedule.
- Otherwise (when using a native email connector in Antigravity, Claude, or
  ChatGPT), embed their chosen preferences directly into their scheduled
  automation or recurring task prompt and offer to run a quick **preview**
  (without sending an email) right away.

## Step 1: Pick Cadence & Available Email Connector

Determine the cadence from the user's request (`daily` = 24 hours, `weekly` = 7
days). If unspecified, check `substack_get_config` (when using the bundled MCP
server) or default to `daily`.

Use whichever email tool or connector is already available in the environment,
in this order:

1. **Bundled MCP server (`substack-daily-digest-gmail`)** (when connected):
   Call `substack_list_posts` (passing `cadence: "daily"` or `"weekly"`). It
   automatically filters noise and duplicates, pins VIP publications, flags
   paywalled previews, estimates read time, and extracts canonical URLs.
2. **Any connected native email connector, plugin, or MCP** (Gmail, Outlook /
   Microsoft 365, Apple Mail, Fastmail, or custom email MCP): Search for emails
   from sender domain `substack.com` received in the last 24 hours (daily) or
   7 days (weekly), read each matching message, apply the exclusion rules
   below, and send or draft the digest to the user's own email address.

## Step 2: Filter Out Non-Newsletter Emails

Keep **only** actual Substack newsletter posts. Exclude all of the following:

- Subscription receipts, billing confirmations, renewals, or payment failures
- Welcome emails ("Welcome to ...", "Thanks for subscribing")
- Login codes, magic sign-in links, or account security notices
- Comment replies, mentions, likes, restacks, subscriber notifications, and
  Substack Chat thread alerts ("New thread from ...")
- Substack platform emails (`on+*@substack.com`, `no-reply@substack.com`,
  `notifications@substack.com`, `hello@substack.com`, `digest@substack.com`)

## Step 3: Handle Empty Runs

If **zero** qualifying new Substack newsletter posts arrived in the window:

- **Do not send an email.**
- Report briefly that no new Substack posts were found.

## Step 4: Draft the Digest

Keep the tone concise, scannable, and objective. Use plain language and avoid
filler.

- **Recipient**: The user's own email address.
- **Subject**:
  - Daily: `Daily Substack Digest - [Today's Date]` (e.g., `Daily Substack Digest - December 18, 2026`)
  - Weekly: `Weekly Substack Digest - [Date Range]` (e.g., `Weekly Substack Digest - Dec 12 - Dec 18, 2026`)
- **Structure**:
  1. **Overview**: Exactly 2 sentences summarizing any common themes across the
     posts (or noting the range of topics if unrelated).
  2. **Topic grouping (Weekly mode)**: Group posts under 2 to 4 clear topic
     headings so long weekly roundups stay scannable. Keep VIP publications at
     the top.
  3. **Post summaries** (repeat for each qualifying post):
     - **Title & Publication / Author** (add `[Preview only]` if paywalled, and
       estimated read time such as `6 min read` when available)
     - **3 to 4 bullet points** summarizing the core arguments, insights, or news
       (do not pretend a paywalled preview is the full essay)
     - **1 notable takeaway or quote** (include only when applicable)
     - **Direct link** to read the full post on Substack (stripped of tracking
       parameters)

## Step 5: Optional Audio Podcast (Opt-In Only)

Only run this step if `enablePodcast` is `true` in `substack_get_config` OR the
user explicitly asks for a podcast / audio briefing. Do **not** generate audio
otherwise.

- Write a tight 2 to 4 minute spoken script covering the common themes and key
  takeaways from the qualifying posts.
- If `podcastStyle` is `"two-host"`, write natural back-and-forth dialogue
  using speaker labels `Alex:` and `Sam:`. If `"solo"`, write a crisp
  single-anchor briefing.
- Call `substack_generate_podcast` to save the audio file (`.m4a`, `.mp3`, or
  `.wav`).
- If `substack_generate_podcast` fails because no TTS API key is configured,
  do **not** abort the digest: still send the written digest email in Step 6
  and include a short note telling the user to set `GEMINI_API_KEY` (for
  two-host or solo studio voices) or `OPENAI_API_KEY` (for solo voice) to
  enable audio on future runs.
- If `attachPodcastToEmail` is `true` (default when enabled) and audio
  succeeded, pass the returned `filePath` as `audioAttachmentPath` in Step 6.

## Step 6: Send, Record, or Preview

- If the user asked to **preview** or **dry-run**, display the digest in chat
  and do not send an email or archive messages.
- Otherwise, send the digest email to the user's own address using
  `substack_send_digest` (when the bundled MCP server is connected) or their
  connected email tool (sending directly, or creating a draft if their
  connector is draft-only). Confirm how many posts were included, whether an
  audio briefing was attached, and whether inbox archiving ran.
