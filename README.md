# Substack Digest (Daily or Weekly)

Turn your Substack newsletters into **one clean daily or weekly email** using the AI app and email inbox you already have (**Antigravity**, **Claude**, or **ChatGPT** with **Gmail**, **Outlook**, or **Apple Mail**).

No coding or terminal is required.

![In-App Chat Setup](assets/screenshots/01-setup-wizard.png)

## Quick Start (3 Steps, Under 2 Minutes)

### Step 1: Download the Skill
**[Download substack-digest-skill.zip](https://github.com/wassimajzoub7-art/substack-daily-digest/releases/latest/download/substack-digest-skill.zip)**

### Step 2: Add It to Your AI App
- **Claude (Claude.ai / Claude Desktop):** Go to **Customize > Skills > Upload a skill** and upload `substack-digest-skill.zip`.
- **Antigravity:** Unzip `substack-digest-skill.zip` and add the `substack-digest` folder to **Customizations > Skills** (or drop it into `~/.gemini/config/skills/`).
- **OpenAI Codex:** Unzip `substack-digest-skill.zip` and drop the `substack-digest` folder into `~/.codex/skills/`.
- **ChatGPT (web/mobile):** Connect **Gmail** or **Outlook**, open **Tasks**, and paste a prompt from [platforms/chatgpt-task-prompt.md](platforms/chatgpt-task-prompt.md).

### Step 3: Set It Up in Chat
Make sure your email connector (Gmail, Outlook, or Apple Mail) is turned on, then open a new chat and say:
> **"Set up my Substack digest"**

Answer 4 quick questions (Daily or Weekly, delivery time, favorite writers to pin, and optional inbox cleanup) and you are done.

![Cross-Platform Setup](assets/screenshots/02-cross-platform-install.png)

## What You Get in Your Inbox

- **Daily or Weekly choice:** Daily covers the last 24 hours; Weekly covers the last 7 days and groups posts by topic so long roundups stay easy to scan.
- **No inbox clutter:** Automatically skips payment receipts, welcome emails, login codes, comment replies, Substack Chat alerts, and Substack promotional emails. If no new posts arrived, it sends nothing.
- **Honest summaries:** Every post includes a 3 to 4 bullet summary, 1 notable takeaway, estimated reading time, a `Preview only` tag if the post is behind a paywall, and a clean link to the full article.
- **VIP pinning & optional inbox cleanup:** Pin favorite newsletters to the top, exclude noisy ones, and optionally archive processed newsletters under a `Substack-Digested` label.
- **Optional audio briefing (off by default):** Turn any digest into a 2 to 4 minute solo or two-host podcast attached right inside the email.
- **Private by design:** There is no third-party server or subscription. Everything runs on your own account.

![Digest Email Preview](assets/screenshots/03-digest-email-preview.png)

---

## Advanced (Optional): Local Gmail Connector & Studio Audio Attachments

Most people do not need this section. Use it only if you run a terminal client (Claude Code or OpenAI Codex) without a built-in email connector, or if you want automatic `Substack-Digested` Gmail archiving and studio `.m4a` audio attachments sent directly to Gmail.

1. Build the local connector:
   ```bash
   cd mcp-server
   npm install
   npm run build
   ```
2. Connect Gmail once: create a Desktop App OAuth 2.0 client in Google Cloud Console with the **Gmail API** enabled, save the JSON to `~/.config/substack-daily-digest/credentials.json`, and run:
   ```bash
   npm run auth
   ```
   Your token stays on your computer at `~/.config/substack-daily-digest/token.json` (mode `0600`).
3. *(Optional, for studio audio briefings)* Set `GEMINI_API_KEY` (for natural two-host or solo voices) or `OPENAI_API_KEY` (for solo voice) in your environment or MCP config. If you turn on audio without a key, the written email still sends normally.

### Included Local Tools

| Tool | What it does |
| :--- | :--- |
| `substack_get_config` | Reads your saved preferences (daily/weekly, VIP/exclude lists, auto-archive, opt-in podcast). |
| `substack_save_config` | Saves your preferences directly from chat (or run `npm run init` in a terminal). |
| `substack_get_profile` | Returns your connected Gmail address. |
| `substack_list_posts` | Fetches daily (24h) or weekly (7d) posts, filters noise and 30-day duplicates, flags paywalls, estimates read time, and pins VIPs. |
| `substack_generate_podcast` | Opt-in: turns a solo or two-host script into a compact `.m4a` or `.mp3` audio briefing. |
| `substack_send_digest` | Sends the HTML and plain-text digest, attaches optional audio, records digested IDs, and optionally labels and archives processed emails. |

### Run Tests

```bash
cd mcp-server
npm test
```

## Disclaimer

This is an independent, open-source personal productivity tool. It is not affiliated with, sponsored by, or endorsed by Substack, Google, Anthropic, or OpenAI. It is designed strictly for summarizing newsletters you personally subscribe to and receive in your own inbox, and should not be used to bypass paywalls or redistribute paid publications to others.
