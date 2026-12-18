---
name: substack-digest
description: >-
  Check Gmail for Substack newsletter posts received in the last 24 hours
  (daily mode) or last 7 days (weekly mode), filter out receipts, welcome
  emails, login codes, and comment replies, flag paywalled previews, and send a
  concise digest email to the user's own inbox. Use when asked to run, preview,
  or schedule a daily or weekly Substack digest.
---

# Substack Digest (Daily & Weekly)

Read Substack newsletter posts received in Gmail over the last 24 hours (daily)
or 7 days (weekly), filter out transactional and social noise, and send a
single scannable digest email to the user's own address.

## Step 1: Pick Cadence & Gmail Tool

Determine the cadence from the user's request (`daily` = 24 hours, `weekly` = 7
days). If unspecified, check `substack_get_config` (when using the bundled MCP
server) or default to `daily`.

Use whichever Gmail tool is available, in this order:

1. **Bundled MCP server (`substack-daily-digest-gmail`)**: Call
   `substack_list_posts` (passing `cadence: "daily"` or `"weekly"`). It
   automatically excludes noise and previously digested emails, pins VIP
   publications to the top, flags paywalled previews (`isPaywalled`), estimates
   read time (`estimatedReadMinutes`), and extracts canonical Substack URLs.
2. **Native Gmail CLI or plugin** (such as Antigravity's `gmail` CLI): Search
   with `from:substack.com newer_than:1d` (daily) or
   `from:substack.com newer_than:7d` (weekly), read each matching message, and
   send the digest to the authenticated user's own address.
3. **Platform Gmail connector** (Claude Gmail connector or ChatGPT Gmail
   connector): Search Gmail for `from:substack.com` within the chosen window,
   apply the exclusion rules below, and send or draft the digest.

## Step 2: Filter Out Non-Newsletter Emails

Keep **only** actual Substack newsletter posts. Exclude all of the following:

- Subscription receipts, billing confirmations, renewals, or payment failures
- Welcome emails ("Welcome to ...", "Thanks for subscribing")
- Login codes, magic sign-in links, or account security notices
- Comment replies, mentions, likes, restacks, or subscriber notifications
- Substack app promos or weekly recommendation roundups from Substack itself

## Step 3: Handle Empty Runs

If **zero** qualifying new Substack newsletter posts arrived in the window:

- **Do not send an email.**
- Report briefly that no new Substack posts were found.

## Step 4: Draft the Digest

Keep the tone concise, scannable, and objective. Use plain language and avoid
filler.

- **Recipient**: The user's own Gmail address.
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
     - **Direct link** to read the full post on Substack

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
- Otherwise, send the digest email using `substack_send_digest` (passing
  `cadence`, `digestedMessageIds`, `audioAttachmentPath` if generated, and any
  `topic`, `isPaywalled`, `isVip`, and `estimatedReadMinutes` fields so the
  server records deduplication state and optionally labels and archives
  processed emails) or the platform's Gmail send tool. Confirm how many posts
  were included, whether an audio briefing was attached, and whether inbox
  archiving ran.
