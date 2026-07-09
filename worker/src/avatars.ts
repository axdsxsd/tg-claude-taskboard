import { promises as fs } from "node:fs";
import path from "node:path";
import type { TelegramClient } from "telegram";
import { config } from "./config.js";
import { q } from "./db.js";

// Download a person's Telegram profile photo into the media dir.
// Returns the relative filename, or null if they have no photo / it fails.
export async function downloadAvatar(client: TelegramClient, entity: any, tgId: string): Promise<string | null> {
  try {
    const buf = await client.downloadProfilePhoto(entity, {});
    if (!buf || !(buf as Buffer).length) return null;
    await fs.mkdir(config.mediaDir, { recursive: true });
    const fname = `avatar-${tgId}.jpg`;
    await fs.writeFile(path.join(config.mediaDir, fname), buf as Buffer);
    return fname;
  } catch {
    return null;
  }
}

// One-off at startup: fetch photos for known people that don't have one yet.
export async function syncAvatars(client: TelegramClient): Promise<void> {
  const people = await q<{ id: number; tg_user_id: string }>(
    `SELECT id, tg_user_id FROM people WHERE avatar_path IS NULL AND tg_user_id IS NOT NULL`,
  );
  if (!people.length) return;
  try {
    await client.getDialogs({ limit: 500 }); // populate entity cache / access hashes
  } catch {
    /* best-effort */
  }
  let n = 0;
  for (const p of people) {
    try {
      const ent = await client.getEntity(Number(p.tg_user_id));
      const av = await downloadAvatar(client, ent, p.tg_user_id);
      if (av) {
        await q(`UPDATE people SET avatar_path = $1 WHERE id = $2`, [av, p.id]);
        n++;
      }
    } catch {
      /* skip people we can't resolve */
    }
  }
  if (n) console.log(`[avatars] fetched ${n} profile photos`);
}
