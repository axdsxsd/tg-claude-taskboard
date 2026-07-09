import { NewMessage, type NewMessageEvent } from "telegram/events/index.js";
import { makeClient } from "./telegram.js";
import { config } from "./config.js";
import { q } from "./db.js";
import { storeMessage } from "./ingest.js";
import { processUnprocessed } from "./processor.js";
import { syncOwner } from "./owner.js";
import { syncAvatars } from "./avatars.js";
import { catchUp } from "./catchup.js";

let trackedChatIds = new Set<string>();

async function refreshTrackedChats() {
  const rows = await q<{ chat_id: string }>(`SELECT DISTINCT chat_id FROM project_chats`);
  trackedChatIds = new Set(rows.map((r) => r.chat_id));
}

async function main() {
  if (!config.tg.session) {
    console.error("No TG_SESSION in .env — run `yarn login` first.");
    process.exit(1);
  }

  const client = makeClient();
  await client.connect();
  const owner = await syncOwner(client);
  console.log(`[tg] connected as ${owner.name}${owner.username ? ` (@${owner.username})` : ""} — board owner`);

  await refreshTrackedChats();
  console.log(`[tg] tracking ${trackedChatIds.size} chats`);

  await syncAvatars(client); // one-off: fetch profile photos for known people
  await catchUp(client, trackedChatIds); // pull messages missed while the worker was down

  // real-time: store every incoming message from a tracked chat
  client.addEventHandler(async (event: NewMessageEvent) => {
    const msg = event.message;
    try {
      const id = await storeMessage(client, msg as any, trackedChatIds);
      if (id) console.log(`[tg] stored msg ${id} from chat ${msg.chatId?.toString()}`);
    } catch (e) {
      console.error("[tg] store failed:", (e as Error).message);
    }
  }, new NewMessage({}));

  // periodic: refresh config + run the classifier over new messages.
  // guard against overlap — a batch run can take longer than the interval.
  let ticking = false;
  const tick = async () => {
    if (ticking) return;
    ticking = true;
    try {
      await refreshTrackedChats();
      const n = await processUnprocessed();
      if (n) console.log(`[loop] processed ${n} messages`);
    } catch (e) {
      console.error("[loop] error:", (e as Error).message);
    } finally {
      ticking = false;
    }
  };
  await tick();
  setInterval(tick, config.pollIntervalMs);

  console.log(`[loop] running every ${config.pollIntervalMs}ms — Ctrl+C to stop`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
