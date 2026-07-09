import path from "node:path";
import { config } from "./config.js";
import { q, one } from "./db.js";
import { classifyBatch, type BatchInput, type BatchMessage } from "./classifier.js";
import { loadOwner, type Owner } from "./owner.js";

type MsgRow = {
  id: number;
  chat_id: string;
  sender_tg_id: string | null;
  sender_name: string;
  text: string;
  reply_to_text: string | null;
  reply_to_sender: string | null;
  media: { type: string; path: string; transcript?: string }[];
};

const BATCH = 60; // messages per Claude call

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

async function attachMedia(taskId: number, msg: MsgRow) {
  for (const m of msg.media) {
    if (m.type !== "image" && m.type !== "video") continue;
    await q(
      `INSERT INTO task_media (task_id, message_id, type, path, transcript)
       SELECT $1, $2, $3, $4, $5
       WHERE NOT EXISTS (SELECT 1 FROM task_media WHERE task_id = $1 AND message_id = $2 AND path = $4)`,
      [taskId, msg.id, m.type, m.path, m.transcript ?? null],
    );
  }
}

async function linkTaskMessages(taskId: number, rows: MsgRow[]) {
  for (const m of rows) {
    await q(`INSERT INTO task_messages (task_id, message_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [taskId, m.id]);
    await attachMedia(taskId, m);
  }
}

async function resolvePerson(name: string | null | undefined, fallback: MsgRow): Promise<number | null> {
  if (name) {
    const p = await one<{ id: number }>(`SELECT id FROM people WHERE name = $1 LIMIT 1`, [name]);
    if (p) return p.id;
  }
  if (fallback.sender_tg_id) {
    const p = await one<{ id: number }>(`SELECT id FROM people WHERE tg_user_id = $1`, [fallback.sender_tg_id]);
    if (p) return p.id;
  }
  return null;
}

// Classify one chat's messages (chronological) in batches, applying task ops.
async function handleChat(chatId: string, rows: MsgRow[], owner: Owner) {
  const candidateRows = await q<{ id: number; name: string; description: string | null; team_context: string | null; repo_path: string | null }>(
    `SELECT p.id, p.name, p.description, p.team_context, p.repo_path FROM projects p
       JOIN project_chats pc ON pc.project_id = p.id WHERE pc.chat_id = $1`,
    [chatId],
  );
  if (candidateRows.length === 0) return; // chat not assigned
  const candidateProjects = candidateRows.map(({ repo_path, ...p }) => p);
  const projectIds = candidateRows.map((p) => p.id);
  const repos = candidateRows.map((p) => p.repo_path).filter((r): r is string => !!r);
  const repoPath = repos.length === 1 ? repos[0] : null;

  const chat = await one<{ title: string; kind: string }>(`SELECT title, kind FROM chats WHERE id = $1`, [chatId]);
  const chatKind: "group" | "private" = chat?.kind === "private" ? "private" : "group";

  for (const batch of chunk(rows, BATCH)) {
    // reload open tasks so later batches see tasks created by earlier ones
    const openTasks = await q<{ id: number; project_id: number; title: string; status: string; from: string | null }>(
      `SELECT t.id, t.project_id, t.title, t.status, ppl.name AS from
         FROM tasks t LEFT JOIN people ppl ON ppl.id = t.from_person_id
        WHERE t.project_id = ANY($1) AND t.archived = false`,
      [projectIds],
    );

    const messages: BatchMessage[] = batch.map((m, idx) => ({
      i: idx + 1,
      sender: m.sender_name,
      text: m.text,
      reply: m.reply_to_text ? `${m.reply_to_text}${m.reply_to_sender ? ` — от ${m.reply_to_sender}` : ""}` : null,
      transcripts: m.media.filter((x) => x.transcript).map((x) => x.transcript!),
      imagePaths: m.media.filter((x) => x.type === "image").map((x) => path.join(config.mediaDir, x.path)),
    }));

    const input: BatchInput = {
      chatTitle: chat?.title ?? "",
      chatKind,
      owner: { name: owner.name, username: owner.username },
      repoPath,
      candidateProjects,
      openTasks,
      messages,
    };

    const byIndex = (i?: number | null): MsgRow | undefined => (i && i >= 1 && i <= batch.length ? batch[i - 1] : undefined);
    const refMap = new Map<string, number>();

    const ops = await classifyBatch(input);
    for (const op of ops) {
      try {
        const opRows = (op.msgs ?? []).map(byIndex).filter((m): m is MsgRow => !!m);
        const primary = opRows[0] ?? batch[0];

        if (op.action === "new") {
          const projectId = projectIds.includes(op.project_id ?? -1) ? op.project_id! : projectIds[0];
          const fromId = await resolvePerson(op.from_person, primary);
          const task = await one<{ id: number }>(
            `INSERT INTO tasks (project_id, from_person_id, title, summary, status, source_message_id, has_unseen)
             VALUES ($1, $2, $3, $4, COALESCE($5,'not_started'), $6, true) RETURNING id`,
            [projectId, fromId, op.title ?? "(untitled)", op.summary ?? "", op.status, primary.id],
          );
          if (op.ref) refMap.set(op.ref, task!.id);
          await linkTaskMessages(task!.id, opRows);
        } else {
          // update: target is an existing task id (number) or a batch ref (string)
          let taskId: number | null = null;
          if (typeof op.target === "number") taskId = op.target;
          else if (typeof op.target === "string") taskId = refMap.get(op.target) ?? null;
          if (!taskId) continue;
          const exists = await one<{ id: number }>(`SELECT id FROM tasks WHERE id = $1 AND project_id = ANY($2)`, [taskId, projectIds]);
          if (!exists) continue;
          if (op.note) await q(`INSERT INTO task_updates (task_id, message_id, note) VALUES ($1,$2,$3)`, [taskId, primary.id, op.note]);
          if (op.status) await q(`UPDATE tasks SET status=$1, updated_at=now(), has_unseen=true WHERE id=$2`, [op.status, taskId]);
          else await q(`UPDATE tasks SET updated_at=now(), has_unseen=true WHERE id=$1`, [taskId]);
          await linkTaskMessages(taskId, opRows);
        }
      } catch (e) {
        console.error(`[processor] op failed in ${chatId}:`, (e as Error).message);
      }
    }

    const created = ops.filter((o) => o.action === "new").length;
    const updated = ops.filter((o) => o.action === "update").length;
    console.log(`[processor] ${chat?.title ?? chatId}: ${batch.length} msgs → +${created} tasks, ${updated} updates`);

    await q(`UPDATE messages SET processed = true WHERE id = ANY($1)`, [batch.map((m) => m.id)]);
  }
}

export async function processUnprocessed(): Promise<number> {
  const rows = await q<MsgRow>(
    `SELECT id, chat_id, sender_tg_id, sender_name, text, reply_to_text, reply_to_sender, media
       FROM messages WHERE processed = false ORDER BY chat_id, tg_date ASC, id ASC`,
  );
  if (rows.length === 0) return 0;
  const owner = await loadOwner();

  const byChat = new Map<string, MsgRow[]>();
  for (const r of rows) {
    if (!byChat.has(r.chat_id)) byChat.set(r.chat_id, []);
    byChat.get(r.chat_id)!.push(r);
  }

  for (const [chatId, chatRows] of byChat) {
    try {
      await handleChat(chatId, chatRows, owner);
    } catch (e) {
      console.error(`[processor] chat ${chatId} failed:`, (e as Error).message);
      // mark processed to avoid a retry loop on a persistent error
      await q(`UPDATE messages SET processed = true WHERE id = ANY($1)`, [chatRows.map((m) => m.id)]);
    }
  }
  return rows.length;
}
