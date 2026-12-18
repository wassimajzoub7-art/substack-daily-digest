#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { runInteractiveAuth } from "./auth.js";
import { loadUserConfig, saveUserConfig } from "./config.js";
import {
  getUserProfile,
  listSubstackPosts,
  sendDigestEmail,
} from "./gmail.js";
import { buildCronExpression, runInitWizard } from "./init.js";
import { generatePodcastAudio } from "./podcast.js";

async function startMcpServer(): Promise<void> {
  const server = new McpServer({
    name: "substack-daily-digest-gmail",
    version: "1.1.0",
  });

  server.tool(
    "substack_get_config",
    "Return the user's saved Substack digest preferences (daily/weekly cadence, timezone, archive setting, VIP and excluded publications, and optional podcast settings).",
    {},
    async () => {
      const config = loadUserConfig();
      return {
        content: [{ type: "text", text: JSON.stringify(config, null, 2) }],
      };
    }
  );

  server.tool(
    "substack_save_config",
    "Save the user's Substack digest preferences directly from an in-app chat conversation (no terminal needed). Merges provided fields with existing defaults and returns the updated config plus the generated cron schedule.",
    {
      cadence: z.enum(["daily", "weekly"]).optional(),
      timezone: z.string().min(1).optional(),
      hour: z.number().int().min(0).max(23).optional(),
      weekday: z.number().int().min(0).max(6).optional(),
      archiveAfterDigest: z.boolean().optional(),
      archiveLabel: z.string().min(1).optional(),
      excludePublications: z.array(z.string()).optional(),
      vipPublications: z.array(z.string()).optional(),
      enablePodcast: z.boolean().optional(),
      podcastStyle: z.enum(["solo", "two-host"]).optional(),
      podcastProvider: z.enum(["auto", "gemini", "openai", "local"]).optional(),
      attachPodcastToEmail: z.boolean().optional(),
    },
    async (updates) => {
      const current = loadUserConfig();
      const merged = {
        ...current,
        ...Object.fromEntries(
          Object.entries(updates).filter(([, value]) => value !== undefined)
        ),
      };
      saveUserConfig(merged);
      const cron = buildCronExpression(merged);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ saved: true, cron, config: merged }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "substack_get_profile",
    "Return the authenticated Gmail address for sending the Substack digest.",
    {},
    async () => {
      const profile = await getUserProfile();
      return {
        content: [{ type: "text", text: JSON.stringify(profile, null, 2) }],
      };
    }
  );

  server.tool(
    "substack_list_posts",
    "Fetch Substack newsletter posts from Gmail for daily (24h) or weekly (168h) mode, excluding receipts, welcome emails, login codes, comment replies, and previously digested messages. Detects paywalled previews, estimates reading time, and pins VIP publications to the top.",
    {
      cadence: z
        .enum(["daily", "weekly"])
        .optional()
        .describe('Digest cadence: "daily" (24h) or "weekly" (7 days). Defaults to saved user config.'),
      hours: z
        .number()
        .int()
        .min(1)
        .max(336)
        .optional()
        .describe("Optional custom lookback window in hours (overrides cadence default)."),
      skipAlreadyDigested: z
        .boolean()
        .default(true)
        .describe("Skip Gmail message IDs already included in a prior sent digest (default: true)."),
      excludePublications: z
        .array(z.string())
        .optional()
        .describe("Optional publication names or sender addresses to exclude."),
      vipPublications: z
        .array(z.string())
        .optional()
        .describe("Optional VIP publication names or sender addresses to pin at the top."),
    },
    async ({
      cadence,
      hours,
      skipAlreadyDigested,
      excludePublications,
      vipPublications,
    }) => {
      const result = await listSubstackPosts({
        cadence,
        hours,
        skipAlreadyDigested,
        excludePublications,
        vipPublications,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "substack_generate_podcast",
    "Optional opt-in tool: turn a spoken digest script into an audio briefing (solo or two-host podcast) using Gemini TTS, OpenAI TTS, or macOS local fallback. Only call when enablePodcast is true in config or the user explicitly asks for a podcast.",
    {
      script: z
        .string()
        .min(20)
        .describe(
          'Spoken script. For two-host mode, format lines with "Alex: ..." and "Sam: ...".'
        ),
      dateLabel: z
        .string()
        .optional()
        .describe('Date label used in the output filename, e.g. "December 18, 2026".'),
      style: z
        .enum(["solo", "two-host"])
        .optional()
        .describe('"solo" or "two-host". Defaults to saved user config.'),
      provider: z
        .enum(["auto", "gemini", "openai", "local"])
        .optional()
        .describe('TTS provider. "auto" prefers GEMINI_API_KEY, then OPENAI_API_KEY, then macOS local.'),
    },
    async ({ script, dateLabel, style, provider }) => {
      const result = await generatePodcastAudio({
        script,
        dateLabel,
        style,
        provider,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "substack_send_digest",
    "Send a formatted HTML and plain-text Daily or Weekly Substack Digest email to the user's own Gmail address, record digested message IDs for deduplication, and optionally label and archive processed newsletters.",
    {
      cadence: z
        .enum(["daily", "weekly"])
        .optional()
        .describe('"daily" or "weekly". Controls subject prefix and topic grouping in weekly mode.'),
      dateLabel: z
        .string()
        .min(1)
        .describe('Formatted date or date range, e.g. "December 18, 2026" or "Dec 12 - Dec 18, 2026".'),
      overview: z
        .string()
        .min(1)
        .describe("2-sentence overview of common themes across the posts."),
      posts: z
        .array(
          z.object({
            title: z.string().min(1),
            publication: z.string().min(1),
            bullets: z.array(z.string().min(1)).min(1).max(5),
            takeaway: z.string().optional(),
            url: z.string().url(),
            topic: z
              .string()
              .optional()
              .describe("Optional theme heading used to group posts in weekly digests."),
            isPaywalled: z.boolean().optional(),
            isVip: z.boolean().optional(),
            estimatedReadMinutes: z.number().int().min(1).optional(),
          })
        )
        .min(1),
      digestedMessageIds: z
        .array(z.string().min(1))
        .optional()
        .describe("Gmail message IDs included in this digest, used for deduplication and optional archiving."),
      archiveAfterDigest: z
        .boolean()
        .optional()
        .describe("If true, apply the Substack-Digested label and archive the digested emails out of Inbox."),
      audioAttachmentPath: z
        .string()
        .optional()
        .describe("Optional local path to a generated podcast audio file to attach to the email."),
      to: z
        .string()
        .email()
        .optional()
        .describe("Optional recipient override; defaults to the authenticated Gmail address."),
    },
    async ({
      cadence,
      dateLabel,
      overview,
      posts,
      digestedMessageIds,
      archiveAfterDigest,
      audioAttachmentPath,
      to,
    }) => {
      const sent = await sendDigestEmail(
        { cadence, dateLabel, overview, posts },
        {
          recipientOverride: to,
          digestedMessageIds,
          archiveAfterDigest,
          audioAttachmentPath,
        }
      );
      return {
        content: [{ type: "text", text: JSON.stringify(sent, null, 2) }],
      };
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (command === "auth") {
    await runInteractiveAuth();
    return;
  }
  if (command === "init") {
    await runInitWizard();
    return;
  }
  await startMcpServer();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
