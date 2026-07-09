import { spawn } from "node:child_process";
import { config } from "./config.js";

export const STATUSES = [
  "not_started",
  "in_progress",
  "done",
  "tested",
  "deployed",
  "prod",
  "prod_verified",
] as const;

export type BatchMessage = {
  i: number; // 1-based index within the batch
  sender: string;
  text: string;
  reply: string | null; // replied-to message content
  transcripts: string[]; // from video/voice
  imagePaths: string[]; // absolute screenshot paths
};

export type BatchInput = {
  chatTitle: string;
  chatKind: "group" | "private";
  owner: { name: string | null; username: string | null };
  repoPath: string | null;
  candidateProjects: { id: number; name: string; description?: string | null; team_context?: string | null }[];
  openTasks: { id: number; project_id: number; title: string; status: string; from: string | null }[];
  messages: BatchMessage[];
};

// One operation the model wants applied to the board.
export type BatchOp = {
  action: "new" | "update";
  ref?: string | null; // handle for a NEW task, referenced by later updates in the same batch
  target?: number | string | null; // for update: existing task id (number) or a new task's ref (string)
  msgs?: number[] | null; // ALL 1-based message indices that belong to this task (first = primary)
  project_id?: number | null;
  from_person?: string | null;
  title?: string | null;
  summary?: string | null;
  status?: (typeof STATUSES)[number] | null;
  note?: string | null; // for update
  reason?: string;
};

function buildPrompt(inp: BatchInput): string {
  const ownerLabel = `${inp.owner.name ?? "the owner"}${inp.owner.username ? ` (@${inp.owner.username})` : ""}`;

  const transcript = inp.messages
    .map((m) => {
      const parts = [`#${m.i} ${m.sender}: ${m.text || "(no text)"}`];
      if (m.reply) parts.push(`      ↪ reply to: "${m.reply.slice(0, 300)}"`);
      for (const t of m.transcripts) parts.push(`      [voice/video]: ${t}`);
      for (const p of m.imagePaths) parts.push(`      [screenshot: ${p}]`);
      return parts.join("\n");
    })
    .join("\n");

  return `You triage a Telegram chat into a work task board that belongs to ONE developer — the board owner. You get the recent conversation from ONE chat and must extract ONLY the tasks that are work FOR THE OWNER. Most messages are NOT tasks — output nothing for them.

BOARD OWNER: ${ownerLabel}. Only track work meant for the owner. Work assigned to a teammate is NOT the owner's.

CHAT: ${inp.chatTitle} (${inp.chatKind === "private" ? "private 1:1 DM with the owner" : "group chat"})

PROJECTS this chat is linked to (a task must clearly concern one of these products; the TEAM note says whose area is whose):
${
  inp.candidateProjects
    .map(
      (p) =>
        `  - id=${p.id} "${p.name}"${p.description ? `\n      ${p.description}` : ""}${p.team_context ? `\n      TEAM: ${p.team_context}` : ""}`,
    )
    .join("\n") || "  (none)"
}

ALREADY-OPEN TASKS on the board for these projects (a message may be an update to one of these — reference by its numeric id):
${
  inp.openTasks.length
    ? inp.openTasks.map((t) => `  - id=${t.id} [${t.status}] "${t.title}" (from ${t.from ?? "?"})`).join("\n")
    : "  (none)"
}

CONVERSATION (chronological; #N is the message index):
${transcript}

RULES — precision over recall:
- Extract a task ONLY for concrete WORK on one of the projects (bug report, change/feature request, assigned task) that clearly matches its domain AND is for the OWNER.
- WHO IS IT FOR: By DEFAULT a work task is the OWNER's. Do NOT require the owner to be @mentioned. SKIP a task ONLY when it clearly belongs to someone ELSE:
  · another specific person is explicitly tagged / named as the one who will do it → it's theirs, skip;
  · OR it clearly falls in another teammate's area per the TEAM note (e.g. a frontend task when the owner is backend → the frontend dev's) → skip.
  If neither applies — no other person is singled out and it's not clearly another role's area — treat it as the OWNER's task.
- IGNORE (emit nothing) for: greetings, jokes, reactions, acks, small talk, personal/friendly chatter, arranging calls, opinions, questions with no concrete ask, and the owner's OWN personal side-ideas/hobby projects not part of any project above.
- CONSOLIDATE a thread: if several messages discuss the same task, output ONE "new" task and put follow-up progress as its updates (separate "update" ops targeting that task's ref).
- Track status from the conversation: if a message says work was done/tested/deployed/etc., set status on that task. Statuses: ${STATUSES.join(", ")}.${
    inp.repoPath
      ? `\n- CODEBASE: the matched project's repo is your working directory. You MAY Grep/Glob/Read it to decide whether an issue is backend (owner's) or frontend (a teammate's) ONLY when unclear. Keep it to a couple quick searches.`
      : ""
  }
- LANGUAGE: write title, summary, note in RUSSIAN. title = short imperative (≤8 words).

"msgs" = EVERY message index (#N) in this batch that belongs to this task — the request, all clarifications/discussion, progress reports AND screenshots. This builds the task's message history, so include the whole thread, both sides of the conversation. The first index is the primary message.

OUTPUT — ONLY a JSON object, no prose, no code fences:
{"operations":[
  {"action":"new","ref":"t1","msgs":[<#>,<#>...],"project_id":<int>,"from_person":<str|null>,"title":<str>,"summary":<str>,"status":<status|null>,"reason":<short>},
  {"action":"update","target":"t1"|<existing_task_id>,"msgs":[<#>...],"note":<str>,"status":<status|null>,"reason":<short>}
]}
If there are no tasks at all, output {"operations":[]}.`;
}

function extractJson(text: string): any {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("no JSON in claude output: " + text.slice(0, 200));
  return JSON.parse(text.slice(start, end + 1));
}

function runClaude(prompt: string, opts: { tools: string[]; cwd?: string }): Promise<string> {
  const args = ["-p", "--output-format", "json"];
  if (config.claude.model) args.push("--model", config.claude.model);
  if (opts.tools.length) args.push("--allowedTools", opts.tools.join(" "));

  return new Promise((resolve, reject) => {
    const child = spawn(config.claude.bin, args, { stdio: ["pipe", "pipe", "pipe"], cwd: opts.cwd });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`claude exited ${code}: ${err}`));
      resolve(out);
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

export async function classifyBatch(inp: BatchInput): Promise<BatchOp[]> {
  const hasImages = inp.messages.some((m) => m.imagePaths.length > 0);
  const tools: string[] = [];
  if (hasImages || inp.repoPath) tools.push("Read");
  if (inp.repoPath) tools.push("Grep", "Glob");

  const raw = await runClaude(buildPrompt(inp), { tools, cwd: inp.repoPath ?? undefined });
  const envelope = JSON.parse(raw);
  const resultText: string = envelope.result ?? raw;
  const parsed = extractJson(resultText);
  const ops: BatchOp[] = Array.isArray(parsed?.operations) ? parsed.operations : [];

  return ops
    .filter((o) => o && (o.action === "new" || o.action === "update"))
    .map((o) => ({ ...o, status: o.status && (STATUSES as readonly string[]).includes(o.status) ? o.status : null }));
}
