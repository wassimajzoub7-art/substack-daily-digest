# Substack Digest (Daily & Weekly)

Turn your Substack inbox into one scannable **daily** or **weekly** digest email across **Antigravity**, **Claude**, and **OpenAI (Codex and ChatGPT)**.

This repository packages three portable pieces into one shareable bundle:
1. **Cross-agent skill** (`skills/substack-digest/SKILL.md`): Works with Antigravity, Claude Code, OpenAI Codex, and `npx skills add`.
2. **Native plugin manifests**: Ships `plugin.json` for Antigravity and `.claude-plugin/plugin.json` + `.mcp.json` for Claude Code.
3. **Local Gmail MCP server + `init` wizard** (`mcp-server/`): Lets users pick Daily or Weekly mode, filters out non-post noise, flags paywalled previews, estimates reading time, pins VIP publications, deduplicates across runs, and optionally labels and archives processed emails out of the inbox.

## Key Capabilities

- **Daily or Weekly cadence:** Daily scans the last 24 hours; Weekly scans the last 7 days and groups posts by topic so long roundups stay scannable.
- **Deterministic noise filtering:** Excludes subscription receipts, welcome emails, login codes, comment replies, and any publications you add to your blocklist. Sends nothing if zero new posts arrived.
- **Paywall and reading-time signals:** Labels truncated paid posts as `Preview only` and calculates estimated reading time (`6 min read`) from the full text.
- **VIP pinning and deduplication:** Pins your favorite publications to the top and tracks previously digested message IDs locally for 30 days so posts never repeat.
- **Optional inbox cleanup:** Applies a `Substack-Digested` Gmail label and archives processed newsletters out of your Inbox once the digest is sent.
- **Optional audio podcast (opt-in):** Off by default. Users who enable it in `npm run init` (or ask for it on demand) can turn any digest into a 2 to 4 minute solo briefing or two-host podcast using Gemini TTS (`GEMINI_API_KEY`), OpenAI TTS (`OPENAI_API_KEY`), or a free macOS local fallback, and attach the playable audio file directly to the email.

## Quick Setup (30-Second Wizard)

If you are using the local Gmail MCP server (Claude Code, OpenAI Codex, Claude Desktop, or Antigravity):

```bash
cd mcp-server
npm install
npm run build
npm run init
```

The interactive `init` wizard asks whether you want **Daily** or **Weekly** delivery, your timezone, delivery hour, auto-archive preference, VIP/excluded publications, and target platform, then prints your exact config snippet.

Next, connect Gmail once:
1. Create a Desktop App OAuth 2.0 client in Google Cloud Console with the **Gmail API** enabled and save the JSON to `~/.config/substack-daily-digest/credentials.json`.
2. Run:
   ```bash
   npm run auth
   ```
   Your OAuth token is stored locally at `~/.config/substack-daily-digest/token.json` (mode `0600`) and never leaves your machine.

## Platform Guides

### 1. Antigravity

- Clone this repository into `~/.gemini/config/plugins/substack-daily-digest` (or `.agents/plugins/` in a workspace).
- Use your connected Antigravity Gmail plugin or the local MCP server.
- Schedule it by copying `platforms/antigravity-automation.json` (Daily) or `platforms/antigravity-weekly-automation.json` (Weekly, Sunday 7:00 PM) to `~/.gemini/config/sidecars/substack-digest/sidecar.json`, updating `CRON_TZ=`, and enabling it in the Automations dashboard.

### 2. Claude (Claude Code, Claude Desktop, Claude.ai)

- **Claude Code:** Load this repository as a plugin (reads `.claude-plugin/plugin.json`, `.mcp.json`, and `skills/substack-digest/SKILL.md`) or run `npx skills add <your-github-user>/substack-daily-digest`.
- **Claude Desktop / Claude.ai (no local setup):** Connect the built-in Gmail integration and paste either the Daily or Weekly prompt from `platforms/claude-prompt.md`.

### 3. OpenAI (Codex CLI and ChatGPT)

- **Codex CLI:** Copy `skills/substack-digest/` into `~/.codex/skills/substack-digest` (or install via `npx skills add`) and paste the MCP block from `platforms/codex-config.toml` into `~/.codex/config.toml`.
- **ChatGPT (no local setup):** Connect Gmail in ChatGPT settings and schedule a Daily or Weekly task using `platforms/chatgpt-task-prompt.md`.

## Exposed MCP Tools

| Tool | Purpose |
| :--- | :--- |
| `substack_get_config` | Returns saved preferences (daily/weekly cadence, archive setting, VIP and excluded lists). |
| `substack_get_profile` | Returns the authenticated Gmail address. |
| `substack_list_posts` | Fetches daily (24h) or weekly (7d) Substack posts, filters noise and duplicates, flags paywalls, estimates read time, and pins VIPs. |
| `substack_generate_podcast` | Optional opt-in tool: turns a solo or two-host digest script into a playable audio file (Gemini TTS, OpenAI TTS, or macOS local fallback). |
| `substack_send_digest` | Sends a responsive HTML + plain-text Daily or Weekly (topic-grouped) digest, optionally attaches the podcast audio, records digested IDs, and optionally labels and archives processed emails. |

## Development

Run the full unit test suite:

```bash
cd mcp-server
npm test
```
