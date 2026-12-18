export interface RawEmailMeta {
  from: string;
  subject: string;
  snippet?: string;
  listId?: string;
}

export interface FilterDecision {
  keep: boolean;
  reason?: string;
}

export interface PublicationFilterOptions {
  excludePublications?: string[];
  vipPublications?: string[];
}

const EXCLUDED_SENDERS = [
  "no-reply@substack.com",
  "noreply@substack.com",
  "notifications@substack.com",
  "support@substack.com",
  "billing@substack.com",
  "hello@substack.com",
  "digest@substack.com",
  "comments@substack.com",
];

const EXCLUDED_SUBJECT_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /\b(sign[- ]?in|log[- ]?in|verification code|verify your email|confirm your email|magic link|one-time code|password reset|reset your password|security alert)\b/i,
    reason: "login_or_security",
  },
  {
    pattern:
      /\b(receipt|invoice|payment (succeeded|failed|received)|billing|subscription (confirmed|renewed|canceled|cancelled|receipt)|your paid subscription|refund)\b/i,
    reason: "subscription_receipt",
  },
  {
    pattern:
      /^(welcome to\b|thanks for subscribing\b|thank you for subscribing\b|you['’]re (now )?subscribed\b|you['’]re on the list\b)/i,
    reason: "welcome_email",
  },
  {
    pattern:
      /\b(replied to your comment|commented on|new comment on|liked your comment|mentioned you in|restacked your|new subscriber|started following you|new reply to|new thread from|new chat from)\b/i,
    reason: "comment_or_social",
  },
];

const PAYWALL_PATTERNS: RegExp[] = [
  /this post is for paid subscribers/i,
  /this post is for paying subscribers/i,
  /upgrade to paid to continue reading/i,
  /become a paid subscriber to read/i,
  /already a paid subscriber\?\s*sign in/i,
  /keep reading with a \d+-day free trial/i,
  /subscribe to continue reading/i,
  /below the paywall/i,
  /that['’]s the free half/i,
];

export function parseFromHeader(from: string): {
  publicationOrAuthor: string;
  email: string;
} {
  const angleMatch = from.match(/^(.*?)\s*<([^>]+)>\s*$/);
  if (angleMatch) {
    const rawName = angleMatch[1].trim().replace(/^["']|["']$/g, "");
    const email = angleMatch[2].trim().toLowerCase();
    return {
      publicationOrAuthor: rawName || email,
      email,
    };
  }
  const clean = from.trim();
  return {
    publicationOrAuthor: clean,
    email: clean.toLowerCase(),
  };
}

export function matchesPublicationList(
  publicationOrAuthor: string,
  fromEmail: string,
  list: string[] | undefined
): boolean {
  if (!list || list.length === 0) return false;
  const pubLower = publicationOrAuthor.toLowerCase();
  const emailLower = fromEmail.toLowerCase();
  return list.some((entry) => {
    const target = entry.trim().toLowerCase();
    if (!target) return false;
    return pubLower.includes(target) || emailLower.includes(target);
  });
}

export function isSubstackNewsletterPost(
  meta: RawEmailMeta,
  options?: PublicationFilterOptions
): FilterDecision {
  const { publicationOrAuthor, email } = parseFromHeader(meta.from);
  const subject = (meta.subject || "").trim();
  const snippet = (meta.snippet || "").trim();

  const isFromSubstack =
    email.endsWith("@substack.com") ||
    email.endsWith(".substack.com") ||
    (meta.listId || "").toLowerCase().includes("substack.com");

  if (!isFromSubstack) {
    return { keep: false, reason: "not_substack" };
  }

  if (EXCLUDED_SENDERS.includes(email) || /^on(\+[^@]+)?@substack\.com$/i.test(email)) {
    return { keep: false, reason: "system_sender" };
  }

  if (
    matchesPublicationList(
      publicationOrAuthor,
      email,
      options?.excludePublications
    )
  ) {
    return { keep: false, reason: "excluded_publication" };
  }

  for (const rule of EXCLUDED_SUBJECT_PATTERNS) {
    if (rule.pattern.test(subject)) {
      return { keep: false, reason: rule.reason };
    }
  }

  if (
    /^re:\s/i.test(subject) ||
    /\breplied to your comment\b/i.test(snippet) ||
    /\byour sign[- ]in code is\b/i.test(snippet) ||
    /\byour receipt from\b/i.test(snippet)
  ) {
    return { keep: false, reason: "snippet_or_reply_filter" };
  }

  return { keep: true };
}

export function detectPaywall(html: string, text: string): boolean {
  const sample = `${html}\n${text}`;
  return PAYWALL_PATTERNS.some((pattern) => pattern.test(sample));
}

export function estimateReadMinutes(cleanText: string): number {
  const words = cleanText
    .replace(/\.\.\.\[truncated\]$/, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  if (words === 0) return 1;
  return Math.max(1, Math.round(words / 225));
}

function cleanSubstackUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const trackingParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
      "token",
      "r",
      "triedRedirect",
      "publication_id",
      "post_id",
      "isFreemail",
      "email_id",
    ];
    for (const key of trackingParams) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function extractPostUrl(html: string, text: string): string | null {
  const combined = `${html}\n${text}`;

  const directMatch = combined.match(
    /https:\/\/[a-z0-9-]+\.substack\.com\/p\/[a-z0-9-]+(?:[/?#][^\s"'<>)]*)?/i
  );
  if (directMatch) {
    return cleanSubstackUrl(directMatch[0]);
  }

  const customDomainMatch = combined.match(
    /https:\/\/(?!substack\.com)[a-z0-9.-]+\/p\/[a-z0-9-]+(?:[/?#][^\s"'<>)]*)?/i
  );
  if (customDomainMatch) {
    return cleanSubstackUrl(customDomainMatch[0]);
  }

  const appLinkMatch = combined.match(
    /https:\/\/substack\.com\/(?:app-link\/post|redirect\/2\/)[^\s"'<>)]+/i
  );
  if (appLinkMatch) {
    return appLinkMatch[0];
  }

  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

export function htmlToCleanText(html: string, maxChars = 12000): string {
  if (!html) return "";

  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  cleaned = decodeHtmlEntities(cleaned)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const footerMarkers = [
    "© 20",
    "Unsubscribe from this publication",
    "Start writing on Substack",
    "Get the app",
  ];
  for (const marker of footerMarkers) {
    const idx = cleaned.lastIndexOf(marker);
    if (idx > cleaned.length * 0.5) {
      cleaned = cleaned.slice(0, idx).trim();
    }
  }

  if (cleaned.length > maxChars) {
    return `${cleaned.slice(0, maxChars).trim()}\n...[truncated]`;
  }
  return cleaned;
}
