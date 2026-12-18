import path from "node:path";
import { stdin as input, stdout as output } from "node:process";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import {
  getUserConfigPath,
  loadUserConfig,
  saveUserConfig,
  type Cadence,
  type PodcastProvider,
  type PodcastStyle,
  type UserDigestConfig,
} from "./config.js";

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function buildCronExpression(
  config: Pick<UserDigestConfig, "cadence" | "timezone" | "hour" | "weekday">
): string {
  const hour = Math.max(0, Math.min(23, Math.floor(config.hour)));
  if (config.cadence === "weekly") {
    const day = Math.max(0, Math.min(6, Math.floor(config.weekday)));
    return `CRON_TZ=${config.timezone} 0 ${hour} * * ${day}`;
  }
  return `CRON_TZ=${config.timezone} 0 ${hour} * * *`;
}

function parseCsvList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function runInitWizard(): Promise<void> {
  const existing = loadUserConfig();
  const rl = readline.createInterface({ input, output });

  try {
    console.log("\nSubstack Digest Setup Wizard\n");

    const cadenceAnswer = (
      await rl.question(
        `1. Cadence - daily or weekly? [${existing.cadence}]: `
      )
    )
      .trim()
      .toLowerCase();
    const cadence: Cadence =
      cadenceAnswer === "weekly" || cadenceAnswer === "w"
        ? "weekly"
        : cadenceAnswer === "daily" || cadenceAnswer === "d"
          ? "daily"
          : existing.cadence;

    const tzAnswer = (
      await rl.question(`2. IANA timezone [${existing.timezone}]: `)
    ).trim();
    const timezone = tzAnswer || existing.timezone;

    const hourAnswer = (
      await rl.question(
        `3. Delivery hour in 24h time (0-23) [${existing.hour}]: `
      )
    ).trim();
    const parsedHour = hourAnswer ? Number.parseInt(hourAnswer, 10) : existing.hour;
    const hour =
      Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23
        ? parsedHour
        : existing.hour;

    let weekday = existing.weekday;
    if (cadence === "weekly") {
      const dayAnswer = (
        await rl.question(
          `4. Day of week (0=Sun, 1=Mon, ..., 6=Sat) [${existing.weekday} - ${WEEKDAY_NAMES[existing.weekday]}]: `
        )
      ).trim();
      const parsedDay = dayAnswer ? Number.parseInt(dayAnswer, 10) : existing.weekday;
      if (Number.isInteger(parsedDay) && parsedDay >= 0 && parsedDay <= 6) {
        weekday = parsedDay;
      }
    }

    const archiveDefault = existing.archiveAfterDigest ? "y" : "n";
    const archiveAnswer = (
      await rl.question(
        `5. Label digested emails as "${existing.archiveLabel}" and archive them out of Inbox? (y/n) [${archiveDefault}]: `
      )
    )
      .trim()
      .toLowerCase();
    const archiveAfterDigest =
      archiveAnswer === "y" || archiveAnswer === "yes"
        ? true
        : archiveAnswer === "n" || archiveAnswer === "no"
          ? false
          : existing.archiveAfterDigest;

    const vipAnswer = (
      await rl.question(
        `6. VIP publications to pin at the top (comma-separated, optional) [${existing.vipPublications.join(", ")}]: `
      )
    ).trim();
    const vipPublications = vipAnswer
      ? parseCsvList(vipAnswer)
      : existing.vipPublications;

    const excludeAnswer = (
      await rl.question(
        `7. Publications to exclude (comma-separated, optional) [${existing.excludePublications.join(", ")}]: `
      )
    ).trim();
    const excludePublications = excludeAnswer
      ? parseCsvList(excludeAnswer)
      : existing.excludePublications;

    const podcastDefault = existing.enablePodcast ? "y" : "n";
    const podcastAnswer = (
      await rl.question(
        `8. Enable optional audio podcast briefing? (y/n) [${podcastDefault}]: `
      )
    )
      .trim()
      .toLowerCase();
    const enablePodcast =
      podcastAnswer === "y" || podcastAnswer === "yes"
        ? true
        : podcastAnswer === "n" || podcastAnswer === "no"
          ? false
          : existing.enablePodcast;

    let podcastStyle: PodcastStyle = existing.podcastStyle;
    let podcastProvider: PodcastProvider = existing.podcastProvider;
    let attachPodcastToEmail = existing.attachPodcastToEmail;

    if (enablePodcast) {
      const styleAnswer = (
        await rl.question(
          `   Podcast style - solo or two-host? [${existing.podcastStyle}]: `
        )
      )
        .trim()
        .toLowerCase();
      if (styleAnswer === "solo" || styleAnswer === "two-host") {
        podcastStyle = styleAnswer;
      }

      const providerAnswer = (
        await rl.question(
          `   Audio provider (auto / gemini / openai / local) [${existing.podcastProvider}]: `
        )
      )
        .trim()
        .toLowerCase();
      if (
        providerAnswer === "auto" ||
        providerAnswer === "gemini" ||
        providerAnswer === "openai" ||
        providerAnswer === "local"
      ) {
        podcastProvider = providerAnswer;
      }

      const attachDefault = existing.attachPodcastToEmail ? "y" : "n";
      const attachAnswer = (
        await rl.question(
          `   Attach audio file to the digest email? (y/n) [${attachDefault}]: `
        )
      )
        .trim()
        .toLowerCase();
      if (attachAnswer === "y" || attachAnswer === "yes") {
        attachPodcastToEmail = true;
      } else if (attachAnswer === "n" || attachAnswer === "no") {
        attachPodcastToEmail = false;
      }
    }

    const platformAnswer = (
      await rl.question(
        "9. Primary AI platform (antigravity / claude / codex / all) [all]: "
      )
    )
      .trim()
      .toLowerCase();
    const platform = platformAnswer || "all";

    const updated: UserDigestConfig = {
      cadence,
      timezone,
      hour,
      weekday,
      archiveAfterDigest,
      archiveLabel: existing.archiveLabel || "Substack-Digested",
      excludePublications,
      vipPublications,
      enablePodcast,
      podcastStyle,
      podcastProvider,
      attachPodcastToEmail,
    };

    saveUserConfig(updated);

    const cron = buildCronExpression(updated);
    const repoRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      ".."
    );
    const serverEntry = path.join(repoRoot, "mcp-server", "dist", "index.js");

    console.log(`\nSaved preferences to ${getUserConfigPath()}`);
    console.log(`Schedule: ${cron}`);

    if (platform === "antigravity" || platform === "all") {
      const lookbackText =
        cadence === "weekly" ? "the last 7 days" : "the last 24 hours";
      const labelTitle =
        cadence === "weekly"
          ? "Weekly Substack Digest"
          : "Daily Substack Digest";
      console.log("\n--- Antigravity sidecar.json snippet ---");
      console.log(
        JSON.stringify(
          {
            builtin: "schedule",
            args: [
              cron,
              "agentapi",
              "new-conversation",
              "--",
              `Use the substack-digest skill in ${cadence} mode to check my Gmail for Substack newsletter posts from ${lookbackText} and email my digest.`,
            ],
            restart_policy: "always",
            display_name: labelTitle,
            description: `Scheduled ${cadence} Substack digest (${cron}).`,
          },
          null,
          2
        )
      );
    }

    if (platform === "codex" || platform === "all") {
      console.log("\n--- OpenAI Codex ~/.codex/config.toml snippet ---");
      console.log("[mcp_servers.substack_daily_digest_gmail]");
      console.log('command = "node"');
      console.log(`args = ["${serverEntry}"]`);
    }

    if (platform === "claude" || platform === "all") {
      console.log("\n--- Claude Code / Claude Desktop ---");
      console.log(
        `Load ${repoRoot} as a Claude Code plugin, or point Claude Desktop to:\n  node "${serverEntry}"`
      );
    }

    console.log(
      '\nNext step: if using the local Gmail MCP server, run "npm run auth" to connect Gmail.\n'
    );
  } finally {
    rl.close();
  }
}
