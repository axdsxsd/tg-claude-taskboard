import { spawn } from "node:child_process";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? "claude";

function runClaude(prompt: string, repoPath: string | null): Promise<string> {
  const args = ["-p", "--output-format", "json"];
  if (repoPath) args.push("--allowedTools", "Read Grep Glob");
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE_BIN, args, { stdio: ["pipe", "pipe", "pipe"], cwd: repoPath ?? undefined });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(err || `claude exited ${code}`))));
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

// GET-or-generate. Returns the stored ТЗ unchanged unless it's missing, `force`
// is set (the "Регенерировать" button), or a NEW task_update landed after the ТЗ
// was generated. A status change in the dashboard does NOT create a task_update,
// so it never invalidates the cached ТЗ.
export async function POST(req: Request) {
  try {
    const { taskId, force } = await req.json();
    const task = (
      await q<{ title: string; summary: string; status: string; tz: string | null; tz_at: string | null; proj: string; repo_path: string | null; from_name: string | null }>(
        `SELECT t.title, t.summary, t.status, t.tz, t.tz_at, p.name AS proj, p.repo_path, ppl.name AS from_name
           FROM tasks t JOIN projects p ON p.id = t.project_id
           LEFT JOIN people ppl ON ppl.id = t.from_person_id WHERE t.id = $1`,
        [taskId],
      )
    )[0];
    if (!task) return Response.json({ error: "task not found" }, { status: 404 });

    // stale = a task_update newer than when the ТЗ was generated
    const lastUpdate = (await q<{ at: string | null }>(`SELECT max(created_at) AS at FROM task_updates WHERE task_id = $1`, [taskId]))[0]?.at;
    const stale = !task.tz_at || (!!lastUpdate && new Date(lastUpdate) > new Date(task.tz_at));

    if (!force && task.tz && task.tz.trim() && !stale) {
      return Response.json({ tz: task.tz, cached: true });
    }

    const updates = await q<{ note: string }>(`SELECT note FROM task_updates WHERE task_id = $1 ORDER BY created_at`, [taskId]);
    const msgs = await q<{ sender_name: string; text: string }>(
      `SELECT DISTINCT m.sender_name, m.text FROM messages m
        WHERE m.id = (SELECT source_message_id FROM tasks WHERE id = $1)
           OR m.id IN (SELECT message_id FROM task_updates WHERE task_id = $1)
           OR m.id IN (SELECT message_id FROM task_media  WHERE task_id = $1)
        ORDER BY m.text`,
      [taskId],
    );

    const prompt = `Сформулируй КОРОТКОЕ ТЗ для кодинг-агента по этой задаче.

ПРОЕКТ: ${task.proj}
ЗАДАЧА: ${task.title}
ОПИСАНИЕ: ${task.summary || "—"}
ОТ: ${task.from_name || "—"}

ОБНОВЛЕНИЯ:
${updates.map((u) => `- ${u.note}`).join("\n") || "—"}

СООБЩЕНИЯ ИЗ ЧАТА:
${msgs.map((m) => `[${m.sender_name}] ${m.text}`).join("\n") || "—"}

Опиши только ДВЕ вещи:
1. Суть задачи — что нужно сделать (по делу, без воды).
2. Ожидаемый результат — как понять, что готово.

НЕ расписывай файлы, строчки кода, структуру проекта или пошаговую реализацию — агент сам решит, как делать. Пиши кратко, на русском. Верни ТОЛЬКО текст ТЗ, без вступлений и markdown-обёрток.`;

    const raw = await runClaude(prompt, null);
    const envelope = JSON.parse(raw);
    const tz: string = (envelope.result ?? "").trim();
    await q(`UPDATE tasks SET tz = $1, tz_at = now() WHERE id = $2`, [tz, taskId]);
    return Response.json({ tz, cached: false });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

// Persist a manually edited ТЗ (so reopening shows the edit, not a regeneration).
export async function PUT(req: Request) {
  try {
    const { taskId, tz } = await req.json();
    if (!taskId) return Response.json({ error: "taskId required" }, { status: 400 });
    await q(`UPDATE tasks SET tz = $1, tz_at = now() WHERE id = $2`, [tz ?? "", taskId]);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
