// One-off: pull recent messages into `messages` (unprocessed) so the next worker
// tick classifies them. Captures reply context + avatars via storeMessage.
// Run while the worker is STOPPED (two clients on one session risk auth kill).
//   yarn backfill <chatId> [days]      — one chat, last N days (default 2)
//   yarn backfill all [days]           — every mapped chat, last N days
import { makeClient } from "./telegram.js";
import { pool, q } from "./db.js";
import { storeMessage } from "./ingest.js";

const target = process.argv[2];
const days = Number(process.argv[3] ?? 2);
const cutoff = Math.floor(Date.now() / 1000) - days * 86400; // unix seconds
if (!target) {
  console.error("usage: yarn backfill <chatId|all> [days]");
  process.exit(1);
}

const client = makeClient();
await client.connect();
await client.getDialogs({ limit: 500 }); // populate entity cache / access hashes

const tracked = new Set(
  (await q<{ chat_id: string }>(`SELECT DISTINCT chat_id FROM project_chats`)).map((r) => r.chat_id),
);

const chatIds = target === "all" ? [...tracked] : [target];

let total = 0;
for (const chatId of chatIds) {
  try {
    const entity = await client.getEntity(Number(chatId));
    // fetch newest-first, keep only messages within the last `days`
    const messages = await client.getMessages(entity, { limit: 300 });
    const recent = messages.filter((m) => (m.date ?? 0) >= cutoff);
    let stored = 0;
    for (const m of [...recent].reverse()) {
      if (!m.message && !m.media) continue;
      const id = await storeMessage(client, m as any, tracked);
      if (id) stored++;
    }
    total += stored;
    const title = (entity as any).title ?? (entity as any).firstName ?? chatId;
    console.log(`  ${String(title).slice(0, 30).padEnd(30)} stored ${stored} (last ${days}d)`);
  } catch (e) {
    console.log(`  chat ${chatId} FAILED: ${(e as Error).message}`);
  }
}

console.log(`\nbackfilled ${total} messages across ${chatIds.length} chats`);
await client.disconnect();
await pool.end();
process.exit(0);
