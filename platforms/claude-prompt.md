# Claude.ai / Claude Desktop Prompt (Native Gmail Connector)

Enable the built-in **Gmail** connector in Claude settings, then pick either the **Daily** or **Weekly** prompt below (or schedule it as a recurring task).

## Option A: Daily (last 24 hours)

```text
Check my Gmail for all Substack newsletter posts received in the last 24 hours (search for emails from substack.com, excluding subscription receipts, welcome emails, login codes, and comment replies).

If there are no new posts, stop and do not send an email.

Otherwise, draft or send a clean daily digest email to my own email address with the subject "Daily Substack Digest - [Today's Date]".

Format the email as follows:
1. A brief 2-sentence overview of any common themes across today's posts.
2. For each newsletter post:
   - Title & Publication / Author (add "[Preview only]" if truncated behind a paywall)
   - 3 to 4 bullet points summarizing the core arguments, insights, or news
   - 1 notable takeaway or quote (if applicable)
   - Direct link to read the full post on Substack

Keep the tone concise, scannable, and objective.
```

## Option B: Weekly (last 7 days, grouped by topic)

```text
Check my Gmail for all Substack newsletter posts received in the last 7 days (search for emails from substack.com, excluding subscription receipts, welcome emails, login codes, and comment replies).

If there are no new posts, stop and do not send an email.

Otherwise, draft or send a clean weekly digest email to my own email address with the subject "Weekly Substack Digest - [Date Range]".

Format the email as follows:
1. A brief 2-sentence overview of the main themes across this week's posts.
2. Group the posts under 2 to 4 clear topic headings. For each newsletter post:
   - Title & Publication / Author (add "[Preview only]" if truncated behind a paywall)
   - 3 to 4 bullet points summarizing the core arguments, insights, or news
   - 1 notable takeaway or quote (if applicable)
   - Direct link to read the full post on Substack

Keep the tone concise, scannable, and objective.
```
