import type { TelegramClient } from "telegram";
import type { Api } from "telegram";
import { q, one } from "./db.js";
import { saveMedia } from "./media.js";
import { downloadAvatar } from "./avatars.js";

function senderName(entity: any): string {
  if (!entity) return "Unknown";
  if (entity.title) return entity.title; // channel/group as sender
  const parts = [entity.firstName, entity.lastName].filter(Boolean);
  if (parts.length) return parts.join(" ");
  if (entity.username) return "@" + entity.username;
  return "Unknown";
}

// Store a raw incoming message (idempotent) and download its media.
// Returns the messages.id, or null if the chat isn't tracked / dupe.
export async function storeMessage(
  client: TelegramClient,
  msg: Api.Message,
  trackedChatIds: Set<string>,
): Promise<number | null> {
  const chatId = msg.chatId?.toString();
  if (!chatId || !trackedChatIds.has(chatId)) return null; // only tracked chats

  const sender = await msg.getSender().catch(() => null);
  const senderTgId = (sender as any)?.id?.toString() ?? null;
  const name = senderName(sender);

  // upsert person (so the dashboard/classifier knows who's who) + grab avatar once
  if (senderTgId) {
    const person = await one<{ id: number; avatar_path: string | null }>(
      `INSERT INTO people (name, tg_user_id, tg_username)
       VALUES ($1, $2, $3)
       ON CONFLICT (tg_user_id) DO UPDATE SET name = EXCLUDED.name,
         tg_username = COALESCE(EXCLUDED.tg_username, people.tg_username)
       RETURNING id, avatar_path`,
      [name, senderTgId, (sender as any)?.username ?? null],
    );
    if (person && !person.avatar_path && sender) {
      const av = await downloadAvatar(client, sender, senderTgId);
      if (av) await q(`UPDATE people SET avatar_path = $1 WHERE id = $2`, [av, person.id]);
    }
  }

  // if this is a reply, pull the replied-to message for context
  let replyText: string | null = null;
  let replySender: string | null = null;
  try {
    if ((msg as any).replyTo) {
      const r: any = await (msg as any).getReplyMessage();
      if (r) {
        replyText = (r.message as string) || null;
        const rs = await r.getSender().catch(() => null);
        replySender = rs ? senderName(rs) : null;
      }
    }
  } catch {
    /* reply fetch is best-effort */
  }

  const row = await one<{ id: number }>(
    `INSERT INTO messages (chat_id, tg_message_id, sender_tg_id, sender_name, text, tg_date, reply_to_text, reply_to_sender)
     VALUES ($1, $2, $3, $4, $5, to_timestamp($6), $7, $8)
     ON CONFLICT (chat_id, tg_message_id) DO NOTHING
     RETURNING id`,
    [chatId, msg.id, senderTgId, name, msg.message ?? "", msg.date, replyText, replySender],
  );
  if (!row) return null; // duplicate

  // download media (screenshots / video / voice) and attach
  try {
    const media = await saveMedia(client, msg, row.id);
    if (media.length) {
      await q(`UPDATE messages SET media = $1 WHERE id = $2`, [JSON.stringify(media), row.id]);
    }
  } catch (e) {
    console.warn(`[ingest] media failed for msg ${row.id}:`, (e as Error).message);
  }

  return row.id;
}
