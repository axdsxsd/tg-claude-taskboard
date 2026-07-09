// Resolve @usernames (or names) to chat ids and upsert into `chats`.
//   yarn resolve return40 tenzorix_dev ...
import { makeClient } from "./telegram.js";
import { pool, q } from "./db.js";

const client = makeClient();
await client.connect();

for (const raw of process.argv.slice(2)) {
  const handle = raw.replace(/^@/, "");
  try {
    const ent: any = await client.getEntity(handle);
    const id = ent.id?.toString();
    const kind = ent.className === "User" ? "private" : "group";
    const title =
      ent.title ??
      [ent.firstName, ent.lastName].filter(Boolean).join(" ") ??
      ent.username ??
      handle;
    await q(
      `INSERT INTO chats (id, title, kind) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, kind = EXCLUDED.kind`,
      [id, title, kind],
    );
    console.log(`@${handle.padEnd(18)} → ${id.padEnd(14)} ${kind.padEnd(8)} ${title}`);
  } catch (e) {
    console.log(`@${handle.padEnd(18)} → FAILED: ${(e as Error).message}`);
  }
}

await client.disconnect();
await pool.end();
process.exit(0);
