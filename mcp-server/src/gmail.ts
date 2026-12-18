import { google, type gmail_v1 } from "googleapis";
import { getAuthorizedClient } from "./auth.js";
import {
  loadDigestState,
  loadUserConfig,
  recordDigestedMessages,
  type Cadence,
} from "./config.js";
import {
  detectPaywall,
  estimateReadMinutes,
  extractPostUrl,
  htmlToCleanText,
  isSubstackNewsletterPost,
  matchesPublicationList,
  parseFromHeader,
} from "./substack-parser.js";
import {
  buildDigestSubject,
  renderDigestHtml,
  renderDigestPlainText,
  type DigestInput,
} from "./digest-renderer.js";

export interface SubstackPost {
  id: string;
  subject: string;
  publicationOrAuthor: string;
  fromEmail: string;
  receivedAt: string;
  url: string | null;
  isPaywalled: boolean;
  isVip: boolean;
  estimatedReadMinutes: number;
  bodyText: string;
}

export interface ListPostsOptions {
  cadence?: Cadence;
  hours?: number;
  skipAlreadyDigested?: boolean;
  excludePublications?: string[];
  vipPublications?: string[];
}

export interface ListPostsResult {
  cadence: Cadence;
  hours: number;
  count: number;
  skippedCount: number;
  alreadyDigestedCount: number;
  posts: SubstackPost[];
}

function getHeader(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string
): string {
  const lower = name.toLowerCase();
  const match = headers?.find((h) => (h.name || "").toLowerCase() === lower);
  return match?.value || "";
}

function decodeBase64Url(data: string | null | undefined): string {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function extractBodyParts(part: gmail_v1.Schema$MessagePart | undefined): {
  html: string;
  text: string;
} {
  if (!part) return { html: "", text: "" };

  let html = "";
  let text = "";

  if (part.mimeType === "text/html" && part.body?.data) {
    html += decodeBase64Url(part.body.data);
  } else if (part.mimeType === "text/plain" && part.body?.data) {
    text += decodeBase64Url(part.body.data);
  }

  if (part.parts) {
    for (const child of part.parts) {
      const nested = extractBodyParts(child);
      if (nested.html) html += `\n${nested.html}`;
      if (nested.text) text += `\n${nested.text}`;
    }
  }

  return { html: html.trim(), text: text.trim() };
}

export async function getUserProfile(): Promise<{ emailAddress: string }> {
  const auth = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth });
  const res = await gmail.users.getProfile({ userId: "me" });
  return { emailAddress: res.data.emailAddress || "" };
}

export async function listSubstackPosts(
  options: ListPostsOptions = {}
): Promise<ListPostsResult> {
  const userConfig = loadUserConfig();
  const cadence: Cadence = options.cadence || userConfig.cadence || "daily";
  const hours = options.hours ?? (cadence === "weekly" ? 168 : 24);
  const skipAlreadyDigested = options.skipAlreadyDigested ?? true;
  const excludePublications =
    options.excludePublications ?? userConfig.excludePublications;
  const vipPublications = options.vipPublications ?? userConfig.vipPublications;

  const state = skipAlreadyDigested
    ? loadDigestState()
    : { digestedMessageIds: {} };

  const auth = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth });

  const afterUnix = Math.floor((Date.now() - hours * 3600 * 1000) / 1000);
  const query = `from:substack.com after:${afterUnix}`;

  const listRes = await gmail.users.messages.list({
    userId: "me",
    q: query,
    maxResults: cadence === "weekly" ? 100 : 50,
  });

  const messageRefs = listRes.data.messages || [];
  const posts: SubstackPost[] = [];
  let skippedCount = 0;
  let alreadyDigestedCount = 0;

  for (const ref of messageRefs) {
    if (!ref.id) continue;
    if (skipAlreadyDigested && state.digestedMessageIds[ref.id]) {
      alreadyDigestedCount += 1;
      continue;
    }

    const msgRes = await gmail.users.messages.get({
      userId: "me",
      id: ref.id,
      format: "full",
    });

    const headers = msgRes.data.payload?.headers;
    const from = getHeader(headers, "From");
    const subject = getHeader(headers, "Subject");
    const date = getHeader(headers, "Date");
    const listId = getHeader(headers, "List-Id");

    const decision = isSubstackNewsletterPost(
      {
        from,
        subject,
        snippet: msgRes.data.snippet || "",
        listId,
      },
      { excludePublications }
    );

    if (!decision.keep) {
      skippedCount += 1;
      continue;
    }

    const { html, text } = extractBodyParts(msgRes.data.payload);
    const { publicationOrAuthor, email } = parseFromHeader(from);
    const url = extractPostUrl(html, text);
    const fullCleanText = html ? htmlToCleanText(html, 50000) : text;
    const estimatedReadMinutes = estimateReadMinutes(fullCleanText);
    const bodyText =
      fullCleanText.length > 12000
        ? `${fullCleanText.slice(0, 12000).trim()}\n...[truncated]`
        : fullCleanText;
    const isPaywalled = detectPaywall(html, text);
    const isVip = matchesPublicationList(
      publicationOrAuthor,
      email,
      vipPublications
    );

    posts.push({
      id: ref.id,
      subject,
      publicationOrAuthor,
      fromEmail: email,
      receivedAt: date,
      url,
      isPaywalled,
      isVip,
      estimatedReadMinutes,
      bodyText,
    });
  }

  // Pin VIP publications to the top while preserving recency order within groups
  posts.sort((a, b) => Number(b.isVip) - Number(a.isVip));

  return {
    cadence,
    hours,
    count: posts.length,
    skippedCount,
    alreadyDigestedCount,
    posts,
  };
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function ensureGmailLabel(
  gmail: gmail_v1.Gmail,
  labelName: string
): Promise<string> {
  const existing = await gmail.users.labels.list({ userId: "me" });
  const match = existing.data.labels?.find(
    (l) => (l.name || "").toLowerCase() === labelName.toLowerCase()
  );
  if (match?.id) return match.id;

  const created = await gmail.users.labels.create({
    userId: "me",
    requestBody: {
      name: labelName,
      labelListVisibility: "labelShow",
      messageListVisibility: "show",
    },
  });
  return created.data.id || "";
}

async function archiveDigestedMessages(
  gmail: gmail_v1.Gmail,
  messageIds: string[],
  labelName: string
): Promise<number> {
  if (messageIds.length === 0) return 0;
  const labelId = await ensureGmailLabel(gmail, labelName);
  let archivedCount = 0;

  for (const id of messageIds) {
    try {
      await gmail.users.messages.modify({
        userId: "me",
        id,
        requestBody: {
          addLabelIds: labelId ? [labelId] : [],
          removeLabelIds: ["INBOX"],
        },
      });
      archivedCount += 1;
    } catch {
      // Continue archiving remaining messages even if one fails
    }
  }
  return archivedCount;
}

export interface SendDigestOptions {
  recipientOverride?: string;
  digestedMessageIds?: string[];
  archiveAfterDigest?: boolean;
  audioAttachmentPath?: string;
}

function guessAudioMimeType(filePath: string): string {
  const ext = filePath.toLowerCase().split(".").pop();
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "wav") return "audio/wav";
  if (ext === "m4a") return "audio/mp4";
  return "application/octet-stream";
}

export function buildMimeDigestMessage(params: {
  to: string;
  subject: string;
  plainText: string;
  html: string;
  attachment?: { filename: string; mimeType: string; content: Buffer };
}): string {
  const altBoundary = `substack_alt_${Date.now()}`;
  const encodedSubject = `=?UTF-8?B?${Buffer.from(params.subject, "utf8").toString("base64")}?=`;

  const altPart = [
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    params.plainText,
    "",
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    params.html,
    "",
    `--${altBoundary}--`,
  ].join("\r\n");

  if (!params.attachment) {
    return [
      `To: ${params.to}`,
      `Subject: ${encodedSubject}`,
      "MIME-Version: 1.0",
      altPart,
    ].join("\r\n");
  }

  const mixedBoundary = `substack_mixed_${Date.now()}`;
  const base64Attachment = params.attachment.content
    .toString("base64")
    .replace(/(.{76})/g, "$1\r\n");

  return [
    `To: ${params.to}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    "",
    `--${mixedBoundary}`,
    altPart,
    "",
    `--${mixedBoundary}`,
    `Content-Type: ${params.attachment.mimeType}; name="${params.attachment.filename}"`,
    `Content-Disposition: attachment; filename="${params.attachment.filename}"`,
    "Content-Transfer-Encoding: base64",
    "",
    base64Attachment,
    "",
    `--${mixedBoundary}--`,
  ].join("\r\n");
}

export async function sendDigestEmail(
  input: DigestInput,
  options: SendDigestOptions = {}
): Promise<{
  messageId: string;
  to: string;
  subject: string;
  recordedIdsCount: number;
  archivedCount: number;
  attachedAudio: string | null;
}> {
  if (input.posts.length === 0) {
    throw new Error("Refusing to send an empty digest (0 posts).");
  }

  const userConfig = loadUserConfig();
  const cadence = input.cadence || userConfig.cadence || "daily";
  const shouldArchive =
    options.archiveAfterDigest ?? userConfig.archiveAfterDigest;
  const digestedMessageIds = options.digestedMessageIds || [];

  const auth = await getAuthorizedClient();
  const gmail = google.gmail({ version: "v1", auth });

  const profile = await gmail.users.getProfile({ userId: "me" });
  const to = options.recipientOverride || profile.data.emailAddress || "";
  if (!to) {
    throw new Error("Could not determine recipient email address.");
  }

  const subject = buildDigestSubject(cadence, input.dateLabel);
  const digestPayload: DigestInput = { ...input, cadence };
  const plainText = renderDigestPlainText(digestPayload);
  const html = renderDigestHtml(digestPayload);

  let attachment:
    | { filename: string; mimeType: string; content: Buffer }
    | undefined;
  if (options.audioAttachmentPath) {
    const fs = await import("node:fs");
    const path = await import("node:path");
    if (fs.existsSync(options.audioAttachmentPath)) {
      attachment = {
        filename: path.basename(options.audioAttachmentPath),
        mimeType: guessAudioMimeType(options.audioAttachmentPath),
        content: fs.readFileSync(options.audioAttachmentPath),
      };
    }
  }

  const mimeMessage = buildMimeDigestMessage({
    to,
    subject,
    plainText,
    html,
    attachment,
  });

  const res = await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: encodeBase64Url(mimeMessage),
    },
  });

  recordDigestedMessages(digestedMessageIds);

  let archivedCount = 0;
  if (shouldArchive && digestedMessageIds.length > 0) {
    archivedCount = await archiveDigestedMessages(
      gmail,
      digestedMessageIds,
      userConfig.archiveLabel || "Substack-Digested"
    );
  }

  return {
    messageId: res.data.id || "",
    to,
    subject,
    recordedIdsCount: digestedMessageIds.length,
    archivedCount,
    attachedAudio: attachment ? attachment.filename : null,
  };
}
