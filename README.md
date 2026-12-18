# Substack Digest (Daily & Weekly)

Turn your Substack newsletters into one scannable **daily** or **weekly** digest email across **Antigravity**, **Claude**, and **OpenAI (Codex and ChatGPT)**, using **any email connector you already have set up** (Gmail, Outlook / Microsoft 365, Apple Mail, or a custom email MCP).

Setup happens right inside the Antigravity, Claude, or ChatGPT chat with no terminal required.

![In-App Chat Setup](assets/screenshots/01-setup-wizard.png)

## Why One Bundle Works Everywhere

1. **Works with your existing email connector:** Use whichever email integration is already connected in Antigravity, Claude, or ChatGPT (Gmail, Outlook, Apple Mail, or any email MCP). For terminal or Gmail power users who want deterministic auto-archiving and studio audio attachments, an optional local Gmail MCP server is included in `mcp-server/`.
2. **In-app guided setup (no terminal needed):** Say *"Set up my Substack digest"* in chat. The assistant asks 4 quick questions (Daily or Weekly, delivery time, optional VIP/exclude lists, optional audio briefing) and saves your config automatically.
3. **High-signal summaries with zero noise:** Filters out receipts, welcome emails, login codes, comment replies, Substack Chat threads, and Substack platform promos (`on+*@substack.com`). Flags paywalled posts as `Preview only`, estimates read time, pins VIP writers to the top, and sends nothing on quiet days.
4. **Optional opt-in studio podcast:** Off by default. Turn it on to attach a 2 to 4 minute solo or two-host audio briefing (via `GEMINI_API_KEY` or `OPENAI_API_KEY`) compressed to ~430 KB `.m4a` right inside your digest email.

![Cross-Platform Install](assets/screenshots/02-cross-platform-install.png)

## Choose Your Platform

### 1. Antigravity
- Clone this repository into `~/.gemini/config/plugins/substack-daily-digest` (or `.agents/plugins/` in a workspace).
- Connect your email plugin (Gmail or any email MCP) and say **"Set up my Substack digest"** in chat.
- To schedule it, copy `platforms/antigravity-automation.json` (Daily) or `platforms/antigravity-weekly-automation.json` (Weekly, Sunday 7:00 PM) to `~/.gemini/config/sidecars/substack-digest/sidecar.json`, update `CRON_TZ=`, and enable it in the Automations dashboard.

### 2. Claude (Claude.ai, Claude Desktop, Claude Code)
- **Claude.ai / Claude Desktop (no terminal):** Connect your built-in **Gmail** or **Outlook** connector and paste a Daily or Weekly prompt from `platforms/claude-prompt.md` (or add the skill and ask *"Set up my Substack digest"*).
- **Claude Code:** Load this repository as a plugin (reads `.claude-plugin/plugin.json`, `.mcp.json`, and `skills/substack-digest/SKILL.md`) or run `npx skills add <your-github-user>/substack-daily-digest`.

### 3. OpenAI (ChatGPT and Codex CLI)
- **ChatGPT (no terminal):** Connect **Gmail** or **Outlook** in ChatGPT settings and schedule a Daily or Weekly task using `platforms/chatgpt-task-prompt.md`.
- **Codex CLI:** Copy `skills/substack-digest/` into `~/.codex/skills/substack-digest` (or install via `npx skills add`) and optionally add `platforms/codex-config.toml` to `~/.codex/config.toml`.

![Digest Email Preview](assets/screenshots/03-digest-email-preview.png)

## Optional: Local Gmail MCP Server (For Direct Sending, Auto-Archive & Studio Podcast Attachments)

Only needed if you use a terminal client without a built-in email connector, or want automatic `Substack-Digested` Gmail archiving and `.m4a` audio podcast attachments:

```bash
cd mcp-server
npm install
npm run build
npm run auth   # saves Google OAuth token locally at ~/.config/substack-daily-digest/token.json (mode 0600)
```

Preferences can then be saved directly from chat via `substack_save_config` (or from the terminal via `npm run init`).

| MCP Tool | Purpose |
| :--- | :--- |
| `substack_get_config` | Reads saved preferences (daily/weekly, VIP/exclude lists, auto-archive, opt-in podcast). |
| `substack_save_config` | Saves preferences directly from an in-app chat conversation (no terminal required). |
| `substack_get_profile` | Returns the authenticated Gmail address. |
| `substack_list_posts` | Fetches daily (24h) or weekly (7d) posts, filters noise and 30-day duplicates, flags paywalls, estimates read time, and pins VIPs. |
| `substack_generate_podcast` | Opt-in: turns a solo or two-host script into a compact `.m4a`/`.mp3` briefing using `GEMINI_API_KEY` or `OPENAI_API_KEY`. |
| `substack_send_digest` | Sends the HTML + plain-text digest, attaches optional audio, records digested IDs, and optionally labels and archives processed emails. |

## Development

```bash
cd mcp-server
npm test
```
