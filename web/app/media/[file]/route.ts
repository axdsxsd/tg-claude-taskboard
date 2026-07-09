import { NextRequest } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";

const MEDIA_DIR = process.env.MEDIA_DIR ?? path.resolve(process.cwd(), "../media");

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".mov": "video/quicktime",
  ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav",
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  // prevent path traversal — only a bare filename is allowed
  const safe = path.basename(file);
  const abs = path.join(MEDIA_DIR, safe);
  try {
    const data = await fs.readFile(abs);
    const ext = path.extname(safe).toLowerCase();
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": MIME[ext] ?? "application/octet-stream", "Cache-Control": "public, max-age=86400" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
