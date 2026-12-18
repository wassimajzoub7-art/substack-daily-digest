import type { Cadence } from "./config.js";

export interface DigestPostItem {
  title: string;
  publication: string;
  bullets: string[];
  takeaway?: string;
  url: string;
  topic?: string;
  isPaywalled?: boolean;
  isVip?: boolean;
  estimatedReadMinutes?: number;
}

export interface DigestInput {
  cadence?: Cadence;
  dateLabel: string;
  overview: string;
  posts: DigestPostItem[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildDigestSubject(
  cadence: Cadence | undefined,
  dateLabel: string
): string {
  const prefix =
    cadence === "weekly" ? "Weekly Substack Digest" : "Daily Substack Digest";
  return `${prefix} - ${dateLabel}`;
}

function groupPostsForRendering(
  posts: DigestPostItem[],
  cadence: Cadence | undefined
): Array<{ heading: string | null; items: DigestPostItem[] }> {
  const hasTopics = posts.some((p) => p.topic && p.topic.trim().length > 0);
  if (cadence !== "weekly" || !hasTopics) {
    return [{ heading: null, items: posts }];
  }

  const groups = new Map<string, DigestPostItem[]>();
  for (const post of posts) {
    const key = post.topic?.trim() || "Other Posts";
    const existing = groups.get(key) || [];
    existing.push(post);
    groups.set(key, existing);
  }

  return Array.from(groups.entries()).map(([heading, items]) => ({
    heading,
    items,
  }));
}

function formatMetaTagsText(post: DigestPostItem): string {
  const tags: string[] = [];
  if (post.isVip) tags.push("VIP");
  if (post.isPaywalled) tags.push("Preview only");
  if (post.estimatedReadMinutes && post.estimatedReadMinutes > 0) {
    tags.push(`${post.estimatedReadMinutes} min read`);
  }
  return tags.length > 0 ? ` [${tags.join(" | ")}]` : "";
}

export function renderDigestPlainText(input: DigestInput): string {
  const subject = buildDigestSubject(input.cadence, input.dateLabel);
  const lines: string[] = [subject, "", "OVERVIEW", input.overview.trim(), ""];

  const groups = groupPostsForRendering(input.posts, input.cadence);

  for (const group of groups) {
    if (group.heading) {
      lines.push(`=== ${group.heading.toUpperCase()} ===`);
      lines.push("");
    }
    for (const post of group.items) {
      lines.push("----------------------------------------");
      lines.push(
        `${post.title} (${post.publication})${formatMetaTagsText(post)}`
      );
      lines.push("");
      for (const bullet of post.bullets) {
        lines.push(`- ${bullet.trim()}`);
      }
      if (post.takeaway && post.takeaway.trim()) {
        lines.push("");
        lines.push(`Notable takeaway: ${post.takeaway.trim()}`);
      }
      lines.push("");
      lines.push(`Read full post: ${post.url}`);
      lines.push("");
    }
  }

  return lines.join("\n").trim();
}

function renderBadgesHtml(post: DigestPostItem): string {
  const badges: string[] = [];
  if (post.isVip) {
    badges.push(
      `<span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#FFF0E6;color:#C2410C;font-size:11px;font-weight:600;">VIP</span>`
    );
  }
  if (post.isPaywalled) {
    badges.push(
      `<span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#F3F4F6;color:#4B5563;font-size:11px;font-weight:600;">Preview only</span>`
    );
  }
  if (post.estimatedReadMinutes && post.estimatedReadMinutes > 0) {
    badges.push(
      `<span style="display:inline-block;margin-left:6px;color:#6B7280;font-size:12px;font-weight:500;">${post.estimatedReadMinutes} min read</span>`
    );
  }
  return badges.join("");
}

export function renderDigestHtml(input: DigestInput): string {
  const kicker =
    input.cadence === "weekly"
      ? "Weekly Substack Digest"
      : "Daily Substack Digest";
  const groups = groupPostsForRendering(input.posts, input.cadence);

  const sectionsHtml = groups
    .map((group) => {
      const headingHtml = group.heading
        ? `<h2 style="margin:28px 0 12px 0;font-size:15px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#374151;">${escapeHtml(group.heading)}</h2>`
        : "";

      const cardsHtml = group.items
        .map((post) => {
          const bulletsHtml = post.bullets
            .map(
              (bullet) =>
                `<li style="margin:0 0 6px 0;line-height:1.5;">${escapeHtml(bullet.trim())}</li>`
            )
            .join("");

          const takeawayHtml =
            post.takeaway && post.takeaway.trim()
              ? `<blockquote style="margin:12px 0;padding:10px 14px;border-left:3px solid #FF6719;background:#FFF7F2;color:#222222;font-size:14px;line-height:1.5;"><strong>Notable takeaway:</strong> ${escapeHtml(post.takeaway.trim())}</blockquote>`
              : "";

          return `
          <div style="margin:0 0 20px 0;padding:18px 20px;border:1px solid #EAEAEA;border-radius:10px;background:#FFFFFF;">
            <div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#FF6719;margin:0 0 4px 0;">
              ${escapeHtml(post.publication)}${renderBadgesHtml(post)}
            </div>
            <h3 style="margin:0 0 12px 0;font-size:18px;line-height:1.35;color:#111111;">
              ${escapeHtml(post.title)}
            </h3>
            <ul style="margin:0 0 12px 0;padding-left:20px;color:#222222;font-size:14px;">
              ${bulletsHtml}
            </ul>
            ${takeawayHtml}
            <div style="margin-top:12px;">
              <a href="${escapeHtml(post.url)}" style="display:inline-block;color:#FF6719;font-weight:600;font-size:14px;text-decoration:none;">Read full post on Substack &rarr;</a>
            </div>
          </div>`;
        })
        .join("\n");

      return `${headingHtml}\n${cardsHtml}`;
    })
    .join("\n");

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px 16px;background:#F7F7F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111111;">
    <div style="max-width:640px;margin:0 auto;">
      <div style="margin:0 0 20px 0;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#FF6719;">${kicker}</div>
        <h1 style="margin:4px 0 0 0;font-size:24px;line-height:1.25;color:#111111;">${escapeHtml(input.dateLabel)}</h1>
      </div>
      <div style="margin:0 0 24px 0;padding:16px 20px;background:#FFFFFF;border-radius:10px;border:1px solid #EAEAEA;font-size:15px;line-height:1.55;color:#222222;">
        ${escapeHtml(input.overview.trim())}
      </div>
      ${sectionsHtml}
    </div>
  </body>
</html>`;
}
