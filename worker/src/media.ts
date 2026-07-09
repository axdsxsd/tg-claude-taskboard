import { promises as fs } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TelegramClient } from "telegram";
import type { Api } from "telegram";
import { config } from "./config.js";

const exec = promisify(execFile);

export type MediaItem = {
  type: "image" | "video" | "audio" | "doc";
  path: string; // relative to media dir (what the dashboard serves)
  mime?: string;
  transcript?: string; // for video/audio
};

// Decide how to treat a message's media.
function classify(msg: Api.Message): { type: MediaItem["type"]; ext: string; transcribe: boolean } | null {
  if (msg.photo) return { type: "image", ext: "jpg", transcribe: false };
  if ((msg as any).videoNote) return { type: "video", ext: "mp4", transcribe: true };
  if ((msg as any).video) return { type: "video", ext: "mp4", transcribe: true };
  if ((msg as any).voice) return { type: "audio", ext: "ogg", transcribe: true };
  const doc = (msg as any).document as Api.Document | undefined;
  if (doc && "mimeType" in doc) {
    const mime = (doc as any).mimeType as string;
    if (mime?.startsWith("image/")) return { type: "image", ext: mime.split("/")[1] || "jpg", transcribe: false };
    if (mime?.startsWith("video/")) return { type: "video", ext: "mp4", transcribe: true };
    if (mime?.startsWith("audio/")) return { type: "audio", ext: "ogg", transcribe: true };
    return { type: "doc", ext: "bin", transcribe: false };
  }
  return null;
}

// Extract audio and run the configured whisper command; returns transcript or "".
export async function transcribe(mediaAbsPath: string): Promise<string> {
  if (!config.whisperCmd) return "";
  const wav = mediaAbsPath.replace(/\.[^.]+$/, "") + ".wav";
  try {
    await exec("ffmpeg", ["-y", "-i", mediaAbsPath, "-ar", "16000", "-ac", "1", wav]);
    const outDir = path.dirname(wav);
    const cmd = config.whisperCmd
      .replaceAll("$AUDIO", `"${wav}"`)
      .replaceAll("$OUTDIR", `"${outDir}"`);
    await exec("bash", ["-lc", cmd]);
    // whisper txt output convention: <basename>.txt next to the audio
    const txtPath = wav.replace(/\.wav$/, ".txt");
    try {
      return (await fs.readFile(txtPath, "utf8")).trim();
    } catch {
      return "";
    }
  } catch (e) {
    console.warn("[media] transcription failed:", (e as Error).message);
    return "";
  } finally {
    fs.unlink(wav).catch(() => {});
  }
}

// Download all media of a message into the media dir; returns descriptors.
export async function saveMedia(
  client: TelegramClient,
  msg: Api.Message,
  msgDbId: number | string,
): Promise<MediaItem[]> {
  if (!msg.media) return [];
  const c = classify(msg);
  if (!c) return [];

  await fs.mkdir(config.mediaDir, { recursive: true });
  const filename = `${msgDbId}.${c.ext}`;
  const absPath = path.join(config.mediaDir, filename);

  const buf = await client.downloadMedia(msg, {});
  if (!buf) return [];
  await fs.writeFile(absPath, buf as Buffer);

  const item: MediaItem = { type: c.type, path: filename };
  if (c.transcribe) {
    const t = await transcribe(absPath);
    if (t) item.transcript = t;
  }
  return [item];
}
