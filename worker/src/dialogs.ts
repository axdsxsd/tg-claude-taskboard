// Lists all your Telegram chats with their ids, and upserts them into the
// `chats` table so the dashboard can offer them when configuring projects.
//   yarn dialogs
import { makeClient } from "./telegram.js";
import { pool, q } from "./db.js";

const client = makeClient();
await client.connect();

const dialogs = await client.getDialogs({ limit: 500 });

console.log(`\nFound ${dialogs.length} dialogs:\n`);
console.log("id".padEnd(16), "kind".padEnd(9), "title");
console.log("-".repeat(60));

for (const d of dialogs) {
  const id = d.id?.toString();
  if (!id) continue;
  const kind = d.isGroup || d.isChannel ? "group" : "private";
  const title = d.title ?? d.name ?? "(no title)";
  console.log(id.padEnd(16), kind.padEnd(9), title);
  await q(
    `INSERT INTO chats (id, title, kind) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, kind = EXCLUDED.kind`,
    [id, title, kind],
  );
}

console.log(`\n✅ Synced ${dialogs.length} chats into the DB. Assign them to projects in the dashboard.\n`);
await client.disconnect();
await pool.end();
process.exit(0);
