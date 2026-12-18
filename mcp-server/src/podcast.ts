import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { getConfigDir } from "./auth.js";
import {
  loadUserConfig,
  type PodcastProvider,
  type PodcastStyle,
} from "./config.js";

const execFileAsync = promisify(execFile);

export interface GeneratePodcastOptions {
  script: string;
  dateLabel?: string;
  style?: PodcastStyle;
  provider?: PodcastProvider;
}

export interface GeneratePodcastResult {
  filePath: string;
  mimeType: string;
  provider: Exclude<PodcastProvider, "auto">;
  style: PodcastStyle;
  bytes: number;
}

export function resolvePodcastProvider(
  requested: PodcastProvider,
  env: NodeJS.ProcessEnv = process.env
): Exclude<PodcastProvider, "auto"> {
  if (requested !== "auto") return requested;
  if (env.GEMINI_API_KEY) return "gemini";
  if (env.OPENAI_API_KEY) return "openai";
  throw new Error(
    "No neural TTS provider configured. Set GEMINI_API_KEY (recommended for two-host podcasts) or OPENAI_API_KEY, or explicitly pass provider=\"local\" for offline macOS fallback."
  );
}

export function pcm16ToWavBuffer(
  pcmData: Buffer,
  sampleRate = 24000,
  numChannels = 1
): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

function slugifyDate(label: string | undefined): string {
  const raw = (label || new Date().toISOString().slice(0, 10)).toLowerCase();
  const slug = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug || "digest";
}

async function maybeCompressWavToM4a(
  wavBuffer: Buffer
): Promise<{ buffer: Buffer; ext: string; mimeType: string }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "substack-wav-"));
  const wavPath = path.join(tmpDir, "in.wav");
  const m4aPath = path.join(tmpDir, "out.m4a");

  try {
    fs.writeFileSync(wavPath, wavBuffer);
    if (process.platform === "darwin") {
      await execFileAsync("afconvert", ["-f", "m4af", "-d", "aac", wavPath, m4aPath]);
      return {
        buffer: fs.readFileSync(m4aPath),
        ext: "m4a",
        mimeType: "audio/mp4",
      };
    }
    await execFileAsync("ffmpeg", ["-y", "-i", wavPath, "-c:a", "aac", "-b:a", "96k", m4aPath]);
    return {
      buffer: fs.readFileSync(m4aPath),
      ext: "m4a",
      mimeType: "audio/mp4",
    };
  } catch {
    return { buffer: wavBuffer, ext: "wav", mimeType: "audio/wav" };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function synthesizeGeminiTts(
  script: string,
  style: PodcastStyle,
  apiKey: string
): Promise<{ buffer: Buffer; ext: string; mimeType: string }> {
  const speechConfig =
    style === "two-host"
      ? {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: "Alex",
                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
              },
              {
                speaker: "Sam",
                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } },
              },
            ],
          },
        }
      : {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
        };

  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent";

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: script }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig,
      },
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Gemini TTS failed (${response.status}): ${errBody}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
        }>;
      };
    }>;
  };

  const inline = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error("Gemini TTS returned no audio data.");
  }

  const rawBuffer = Buffer.from(inline.data, "base64");
  const mime = (inline.mimeType || "").toLowerCase();
  const wavBuffer = mime.includes("wav")
    ? rawBuffer
    : pcm16ToWavBuffer(rawBuffer, 24000, 1);
  return maybeCompressWavToM4a(wavBuffer);
}

async function synthesizeOpenAiTts(
  script: string,
  apiKey: string
): Promise<{ buffer: Buffer; ext: string; mimeType: string }> {
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: "alloy",
      input: script,
      response_format: "mp3",
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`OpenAI TTS failed (${response.status}): ${errBody}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    ext: "mp3",
    mimeType: "audio/mpeg",
  };
}

async function synthesizeLocalMacSay(
  script: string
): Promise<{ buffer: Buffer; ext: string; mimeType: string }> {
  if (process.platform !== "darwin") {
    throw new Error("Local TTS fallback is only supported on macOS.");
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "substack-podcast-"));
  const txtPath = path.join(tmpDir, "script.txt");
  const aiffPath = path.join(tmpDir, "out.aiff");
  const m4aPath = path.join(tmpDir, "out.m4a");

  try {
    const spokenText = script.replace(/^(Alex|Sam):\s*/gim, "");
    fs.writeFileSync(txtPath, spokenText, "utf8");
    await execFileAsync("say", ["-f", txtPath, "-o", aiffPath]);
    await execFileAsync("afconvert", ["-f", "m4af", "-d", "aac", aiffPath, m4aPath]);
    return {
      buffer: fs.readFileSync(m4aPath),
      ext: "m4a",
      mimeType: "audio/mp4",
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function generatePodcastAudio(
  options: GeneratePodcastOptions
): Promise<GeneratePodcastResult> {
  const userConfig = loadUserConfig();
  const style: PodcastStyle = options.style || userConfig.podcastStyle || "two-host";
  const requestedProvider: PodcastProvider =
    options.provider || userConfig.podcastProvider || "auto";
  const provider = resolvePodcastProvider(requestedProvider);

  const script = options.script.trim();
  if (!script) {
    throw new Error("Podcast script cannot be empty.");
  }

  let audio: { buffer: Buffer; ext: string; mimeType: string };
  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is required for Gemini TTS.");
    }
    audio = await synthesizeGeminiTts(script, style, apiKey);
  } else if (provider === "openai") {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required for OpenAI TTS.");
    }
    audio = await synthesizeOpenAiTts(script, apiKey);
  } else {
    audio = await synthesizeLocalMacSay(script);
  }

  const podcastsDir = path.join(getConfigDir(), "podcasts");
  fs.mkdirSync(podcastsDir, { recursive: true });
  const fileName = `substack-digest-${slugifyDate(options.dateLabel)}.${audio.ext}`;
  const filePath = path.join(podcastsDir, fileName);
  fs.writeFileSync(filePath, audio.buffer, { mode: 0o600 });

  return {
    filePath,
    mimeType: audio.mimeType,
    provider,
    style,
    bytes: audio.buffer.length,
  };
}
