import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name} — copy .env.example to .env and fill it`);
  return v;
}

export const config = {
  tg: {
    apiId: Number(req("TG_API_ID")),
    apiHash: req("TG_API_HASH"),
    session: process.env.TG_SESSION ?? "",
  },
  databaseUrl: req("DATABASE_URL"),
  // absolute media dir (resolved relative to worker/ if given as a relative path)
  mediaDir: path.resolve(__dirname, "..", process.env.MEDIA_DIR ?? "../media"),
  claude: {
    bin: process.env.CLAUDE_BIN ?? "claude",
    model: process.env.CLAUDE_MODEL || undefined,
  },
  whisperCmd: process.env.WHISPER_CMD || undefined,
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 20000),
};
