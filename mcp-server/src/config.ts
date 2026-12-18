import fs from "node:fs";
import path from "node:path";
import { getConfigDir } from "./auth.js";

export type Cadence = "daily" | "weekly";
export type PodcastStyle = "solo" | "two-host";
export type PodcastProvider = "auto" | "gemini" | "openai" | "local";

export interface UserDigestConfig {
  cadence: Cadence;
  timezone: string;
  hour: number;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday (used when cadence is "weekly") */
  weekday: number;
  archiveAfterDigest: boolean;
  archiveLabel: string;
  excludePublications: string[];
  vipPublications: string[];
  enablePodcast: boolean;
  podcastStyle: PodcastStyle;
  podcastProvider: PodcastProvider;
  attachPodcastToEmail: boolean;
}

export interface DigestState {
  digestedMessageIds: Record<string, string>;
}

const DEFAULT_CONFIG: UserDigestConfig = {
  cadence: "daily",
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  hour: 19,
  weekday: 0,
  archiveAfterDigest: false,
  archiveLabel: "Substack-Digested",
  excludePublications: [],
  vipPublications: [],
  enablePodcast: false,
  podcastStyle: "two-host",
  podcastProvider: "auto",
  attachPodcastToEmail: true,
};

export function getUserConfigPath(): string {
  return path.join(getConfigDir(), "config.json");
}

export function getStatePath(): string {
  return path.join(getConfigDir(), "state.json");
}

export function loadUserConfig(): UserDigestConfig {
  const filePath = getUserConfigPath();
  if (!fs.existsSync(filePath)) {
    return { ...DEFAULT_CONFIG };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, "utf8")
    ) as Partial<UserDigestConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      excludePublications: Array.isArray(parsed.excludePublications)
        ? parsed.excludePublications
        : [],
      vipPublications: Array.isArray(parsed.vipPublications)
        ? parsed.vipPublications
        : [],
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveUserConfig(config: UserDigestConfig): void {
  fs.mkdirSync(getConfigDir(), { recursive: true });
  fs.writeFileSync(getUserConfigPath(), JSON.stringify(config, null, 2), {
    mode: 0o600,
  });
}

export function loadDigestState(): DigestState {
  const filePath = getStatePath();
  if (!fs.existsSync(filePath)) {
    return { digestedMessageIds: {} };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, "utf8")
    ) as Partial<DigestState>;
    return {
      digestedMessageIds:
        parsed.digestedMessageIds &&
        typeof parsed.digestedMessageIds === "object"
          ? parsed.digestedMessageIds
          : {},
    };
  } catch {
    return { digestedMessageIds: {} };
  }
}

export function recordDigestedMessages(messageIds: string[]): void {
  if (messageIds.length === 0) return;
  const state = loadDigestState();
  const nowIso = new Date().toISOString();
  const cutoffMs = Date.now() - 30 * 24 * 3600 * 1000;

  const pruned: Record<string, string> = {};
  for (const [id, ts] of Object.entries(state.digestedMessageIds)) {
    const parsedMs = Date.parse(ts);
    if (!Number.isNaN(parsedMs) && parsedMs >= cutoffMs) {
      pruned[id] = ts;
    }
  }

  for (const id of messageIds) {
    if (id.trim()) {
      pruned[id.trim()] = nowIso;
    }
  }

  fs.mkdirSync(getConfigDir(), { recursive: true });
  fs.writeFileSync(
    getStatePath(),
    JSON.stringify({ digestedMessageIds: pruned }, null, 2),
    { mode: 0o600 }
  );
}
