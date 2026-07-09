// One-off: drain ALL unprocessed messages through the classifier sequentially,
// in chronological order, with NO overlapping ticks (unlike the live 20s loop).
// Use after wiping tasks + setting messages.processed=false to rebuild the board
// from scratch with transcripts and accumulating open-task context.
//
//   yarn reprocess-all
// Run with the live launchd worker STOPPED so the two don't grab the same rows.
import { processUnprocessed } from "./processor.js";
import { pool } from "./db.js";

let total = 0;
for (;;) {
  const n = await processUnprocessed();
  if (n === 0) break;
  total += n;
  console.log(`... ${total} messages processed so far`);
}
console.log(`done — ${total} messages classified.`);
await pool.end();
