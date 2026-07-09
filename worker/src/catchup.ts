import type { TelegramClient } from "telegram";
import { q, one } from "./db.js";
import { storeMessage } from "./ingest.js";

// Pull messages that arrived while the worker was down (Mac asleep / restarted).
// For each tracked chat, fetch everything newer than the last stored message.
export async function catchUp(client: TelegramClient, tracked: Set<string>): Promise<void> {
  let total = 0;
  for (const chatId of tracked) {
    try {
      const last = await one<{ m: string | null }>(
        `SELECT max(tg_message_id)::text AS m FROM messages WHERE chat_id = $1`,
        [chatId],
      );
      if (!last?.m) continue; // never seen this chat → leave to backfill
      const minId = Number(last.m);
      const msgs = await client.getMessages(await client.getEntity(Number(chatId)), { limit: 100, minId });
      for (const m of [...msgs].reverse()) {
        if (!m.message && !m.media) continue;
        const id = await storeMessage(client, m as any, new Set([chatId]));
        if (id) total++;
      }
    } catch {
      /* best-effort per chat */
    }
  }
  if (total) console.log(`[catchup] pulled ${total} missed messages`);
}
