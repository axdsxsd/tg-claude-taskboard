// One-off: transcribe media that was downloaded before WHISPER_CMD was set.
// Fills messages.media[*].transcript and matching task_media.transcript in place.
// With --reprocess it also flips processed=false for messages that were IGNORED
// (not referenced by any task/update/media), so the loop re-classifies them with
// the fresh transcript. Messages that already produced a task are left processed
// to avoid duplicate tasks — their task_media just gets the transcript filled.
//
//   yarn backfill-transcripts            # transcribe + fill, no re-classification
//   yarn backfill-transcripts --reprocess
// Run while the worker's poll loop won't race you (safe to run alongside; it only
// touches rows that currently have no transcript).
import path from "node:path";
import { promises as fs } from "node:fs";
import { config } from "./config.js";
import { q, pool } from "./db.js";
import { transcribe } from "./media.js";

const reprocess = process.argv.includes("--reprocess");

if (!config.whisperCmd) {
  console.error("WHISPER_CMD is empty in worker/.env — nothing to do.");
  process.exit(1);
}

type Row = { id: number; media: { type: string; path: string; transcript?: string }[] };

const rows = await q<Row>(
  `SELECT id, media FROM messages
    WHERE media @> '[{"type":"audio"}]' OR media @> '[{"type":"video"}]'
    ORDER BY id ASC`,
);

console.log(`Found ${rows.length} messages with audio/video media.`);
let filled = 0;
let reprocessed = 0;

for (const row of rows) {
  let changed = false;
  for (const item of row.media) {
    if (item.type !== "audio" && item.type !== "video") continue;
    if (item.transcript && item.transcript.trim()) continue; // already done
    const abs = path.join(config.mediaDir, item.path);
    try {
      await fs.access(abs);
    } catch {
      console.warn(`  msg ${row.id}: file missing ${item.path} — skip`);
      continue;
    }
    process.stdout.write(`  msg ${row.id} → transcribing ${item.path} ... `);
    const t = await transcribe(abs);
    if (t) {
      item.transcript = t;
      changed = true;
      filled++;
      console.log(`ok (${t.length} chars)`);
    } else {
      console.log("empty");
    }
  }

  if (!changed) continue;

  // persist transcripts back into messages.media
  await q(`UPDATE messages SET media = $1 WHERE id = $2`, [JSON.stringify(row.media), row.id]);

  // mirror into any task_media rows sourced from this message
  for (const item of row.media) {
    if (!item.transcript) continue;
    await q(
      `UPDATE task_media SET transcript = $1
        WHERE message_id = $2 AND path = $3 AND (transcript IS NULL OR transcript = '')`,
      [item.transcript, row.id, item.path],
    );
  }

  if (reprocess) {
    // only re-classify messages that produced NOTHING (were ignored) — safe from dupes
    const used = await q<{ id: number }>(
      `SELECT 1 AS id FROM tasks WHERE source_message_id = $1
       UNION SELECT 1 FROM task_updates WHERE message_id = $1
       UNION SELECT 1 FROM task_media WHERE message_id = $1
       LIMIT 1`,
      [row.id],
    );
    if (used.length === 0) {
      await q(`UPDATE messages SET processed = false WHERE id = $1`, [row.id]);
      reprocessed++;
      console.log(`  msg ${row.id}: was ignored → queued for re-classification`);
    } else {
      console.log(`  msg ${row.id}: already tied to a task → transcript filled, not re-run`);
    }
  }
}

console.log(`\nDone. Transcribed ${filled} media item(s).` + (reprocess ? ` Re-queued ${reprocessed} ignored message(s).` : ""));
await pool.end();
