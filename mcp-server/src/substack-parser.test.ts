import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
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
} from "./digest-renderer.js";
import { buildCronExpression } from "./init.js";
import {
  loadDigestState,
  loadUserConfig,
  recordDigestedMessages,
  saveUserConfig,
} from "./config.js";
import { buildMimeDigestMessage } from "./gmail.js";
import { pcm16ToWavBuffer, resolvePodcastProvider } from "./podcast.js";

test("keeps genuine Substack newsletter posts", () => {
  const decision = isSubstackNewsletterPost({
    from: '"Stratechery" <stratechery@substack.com>',
    subject: "AI Capex and Cloud Margins",
    snippet: "In today's update we look at hyperscaler spending...",
  });
  assert.equal(decision.keep, true);
});

test("excludes subscription receipts, welcome emails, login codes, and comment replies", () => {
  const cases = [
    {
      from: '"Substack" <no-reply@substack.com>',
      subject: "Your sign-in code is 482910",
    },
    {
      from: '"Lenny\'s Newsletter" <lenny@substack.com>',
      subject: "Receipt for your paid subscription to Lenny's Newsletter",
    },
    {
      from: '"One Useful Thing" <oneusefulthing@substack.com>',
      subject: "Welcome to One Useful Thing!",
    },
    {
      from: '"Substack" <notifications@substack.com>',
      subject: "Alex replied to your comment on AI Agents",
    },
    {
      from: '"Some Writer" <writer@substack.com>',
      subject: "Re: Weekly Market Notes",
      snippet: "Jane replied to your comment on Weekly Market Notes",
    },
    {
      from: 'Substack <on+resources@substack.com>',
      subject: "The January lift: How to grow your Substack in the new year",
    },
    {
      from: 'The Intellectual Edge <theintellectualedge@substack.com>',
      subject: "💬 New thread from The Intellectual Edge",
    },
  ];

  for (const email of cases) {
    const decision = isSubstackNewsletterPost(email);
    assert.equal(decision.keep, false, `Expected exclusion for: ${email.subject}`);
  }
});

test("excludes publications listed in excludePublications and matches VIPs", () => {
  const excluded = isSubstackNewsletterPost(
    {
      from: '"Daily Promo" <dailypromo@substack.com>',
      subject: "Weekly Links",
    },
    { excludePublications: ["Daily Promo"] }
  );
  assert.equal(excluded.keep, false);
  assert.equal(excluded.reason, "excluded_publication");

  assert.equal(
    matchesPublicationList("Stratechery", "stratechery@substack.com", [
      "stratechery",
    ]),
    true
  );
  assert.equal(
    matchesPublicationList("Other", "other@substack.com", ["stratechery"]),
    false
  );
});

test("detects paywalled previews and estimates read time", () => {
  assert.equal(
    detectPaywall("<p>Intro...</p><p>This post is for paid subscribers</p>", ""),
    true
  );
  assert.equal(
    detectPaywall("", "That's the free half. Below the paywall: our trade."),
    true
  );
  assert.equal(detectPaywall("<p>Full free essay here.</p>", ""), false);

  const fourFiftyWords = Array.from({ length: 450 }, () => "word").join(" ");
  assert.equal(estimateReadMinutes(fourFiftyWords), 2);
  assert.equal(estimateReadMinutes("short"), 1);
});

test("extracts canonical Substack URL and strips tracking parameters", () => {
  const html = `<a href="https://lennysnewsletter.substack.com/p/product-strategy-2026?utm_source=substack&utm_medium=email&token=abc123">Read in app</a>`;
  assert.equal(
    extractPostUrl(html, ""),
    "https://lennysnewsletter.substack.com/p/product-strategy-2026"
  );
});

test("cleans HTML and removes style tags and footer boilerplate", () => {
  const html = `
    <html>
      <head><style>.a { color: red; }</style></head>
      <body>
        <h1>Big Idea</h1>
        <p>First paragraph &amp; insight.</p>
        <p>Second paragraph with concrete data and analysis for readers.</p>
        <p>Unsubscribe from this publication</p>
      </body>
    </html>
  `;
  const text = htmlToCleanText(html);
  assert.match(text, /Big Idea/);
  assert.match(text, /First paragraph & insight\./);
  assert.doesNotMatch(text, /color: red/);
  assert.doesNotMatch(text, /Unsubscribe from this publication/);
});

test("parses From headers cleanly", () => {
  assert.deepEqual(parseFromHeader('"Ben Thompson" <ben@substack.com>'), {
    publicationOrAuthor: "Ben Thompson",
    email: "ben@substack.com",
  });
});

test("renders daily and weekly digests with topic groups and badges", () => {
  assert.equal(
    buildDigestSubject("daily", "December 18, 2026"),
    "Daily Substack Digest - December 18, 2026"
  );
  assert.equal(
    buildDigestSubject("weekly", "Dec 12 - Dec 18, 2026"),
    "Weekly Substack Digest - Dec 12 - Dec 18, 2026"
  );

  const input = {
    cadence: "weekly" as const,
    dateLabel: "Dec 12 - Dec 18, 2026",
    overview: "Two newsletters examined enterprise AI budgets. Both expect consolidation in 2027.",
    posts: [
      {
        title: "AI Budgets <2027>",
        publication: "Tech Brief",
        topic: "Enterprise AI",
        isVip: true,
        isPaywalled: true,
        estimatedReadMinutes: 7,
        bullets: ["Point one", "Point two", "Point three"],
        takeaway: "Buyers now demand payback under 6 months.",
        url: "https://techbrief.substack.com/p/ai-budgets-2027",
      },
    ],
  };

  const html = renderDigestHtml(input);
  const text = renderDigestPlainText(input);

  assert.match(html, /Weekly Substack Digest/);
  assert.match(html, /Enterprise AI/);
  assert.match(html, /Preview only/);
  assert.match(html, /7 min read/);
  assert.match(html, /AI Budgets &lt;2027&gt;/);
  assert.match(text, /Weekly Substack Digest - Dec 12 - Dec 18, 2026/);
  assert.match(text, /=== ENTERPRISE AI ===/);
  assert.match(text, /\[VIP \| Preview only \| 7 min read\]/);
});

test("builds daily and weekly cron expressions", () => {
  assert.equal(
    buildCronExpression({
      cadence: "daily",
      timezone: "Europe/Paris",
      hour: 19,
      weekday: 0,
    }),
    "CRON_TZ=Europe/Paris 0 19 * * *"
  );
  assert.equal(
    buildCronExpression({
      cadence: "weekly",
      timezone: "America/New_York",
      hour: 19,
      weekday: 0,
    }),
    "CRON_TZ=America/New_York 0 19 * * 0"
  );
});

test("persists config and deduplication state in custom config dir", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "substack-digest-test-"));
  const prev = process.env.SUBSTACK_DIGEST_CONFIG_DIR;
  process.env.SUBSTACK_DIGEST_CONFIG_DIR = tmpDir;

  try {
    saveUserConfig({
      cadence: "weekly",
      timezone: "Europe/Paris",
      hour: 19,
      weekday: 0,
      archiveAfterDigest: true,
      archiveLabel: "Substack-Digested",
      excludePublications: ["Noisy Letter"],
      vipPublications: ["Stratechery"],
      enablePodcast: true,
      podcastStyle: "two-host",
      podcastProvider: "auto",
      attachPodcastToEmail: true,
    });

    const loaded = loadUserConfig();
    assert.equal(loaded.cadence, "weekly");
    assert.equal(loaded.archiveAfterDigest, true);
    assert.equal(loaded.enablePodcast, true);
    assert.equal(loaded.podcastStyle, "two-host");
    assert.deepEqual(loaded.vipPublications, ["Stratechery"]);

    recordDigestedMessages(["msg_1", "msg_2"]);
    const state = loadDigestState();
    assert.ok(state.digestedMessageIds.msg_1);
    assert.ok(state.digestedMessageIds.msg_2);
  } finally {
    if (prev === undefined) {
      delete process.env.SUBSTACK_DIGEST_CONFIG_DIR;
    } else {
      process.env.SUBSTACK_DIGEST_CONFIG_DIR = prev;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("resolves podcast TTS provider and wraps PCM in a valid WAV header", () => {
  assert.equal(resolvePodcastProvider("auto", { GEMINI_API_KEY: "k" }), "gemini");
  assert.equal(resolvePodcastProvider("auto", { OPENAI_API_KEY: "k" }), "openai");
  assert.equal(resolvePodcastProvider("local", {}), "local");
  assert.throws(() => resolvePodcastProvider("auto", {}), /No neural TTS provider/);

  const wav = pcm16ToWavBuffer(Buffer.alloc(100));
  assert.equal(wav.length, 144);
  assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(wav.subarray(8, 12).toString("ascii"), "WAVE");
});

test("builds multipart/mixed MIME email when an audio podcast is attached", () => {
  const mime = buildMimeDigestMessage({
    to: "reader@example.com",
    subject: "Daily Substack Digest - December 18, 2026",
    plainText: "Plain text digest",
    html: "<p>HTML digest</p>",
    attachment: {
      filename: "substack-digest-dec-18.mp3",
      mimeType: "audio/mpeg",
      content: Buffer.from("fake-mp3-bytes"),
    },
  });

  assert.match(mime, /Content-Type: multipart\/mixed;/);
  assert.match(mime, /Content-Type: audio\/mpeg; name="substack-digest-dec-18\.mp3"/);
  assert.match(mime, /Content-Disposition: attachment; filename="substack-digest-dec-18\.mp3"/);
});
