"use server";

import { revalidatePath } from "next/cache";
import { q } from "@/lib/db";

export async function setStatus(taskId: number, status: string) {
  await q(`UPDATE tasks SET status = $1, updated_at = now() WHERE id = $2`, [status, taskId]);
  revalidatePath("/");
}

export async function archiveTask(taskId: number) {
  await q(`UPDATE tasks SET archived = true WHERE id = $1`, [taskId]);
  revalidatePath("/");
}

export async function markSeen(taskId: number) {
  await q(`UPDATE tasks SET has_unseen = false WHERE id = $1`, [taskId]);
  revalidatePath("/");
}

export async function toggleReported(taskId: number, which: "dev" | "prod", value: boolean) {
  const col = which === "dev" ? "reported_dev" : "reported_prod";
  await q(`UPDATE tasks SET ${col} = $1 WHERE id = $2`, [value, taskId]);
  revalidatePath("/");
}

export async function deleteTask(taskId: number) {
  await q(`DELETE FROM tasks WHERE id = $1`, [taskId]);
  revalidatePath("/");
}

export async function createProject(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  await q(`INSERT INTO projects (name) VALUES ($1)`, [name]);
  revalidatePath("/settings");
  revalidatePath("/");
}

export async function deleteProject(projectId: number) {
  await q(`DELETE FROM projects WHERE id = $1`, [projectId]);
  revalidatePath("/settings");
  revalidatePath("/");
}

export async function assignChat(formData: FormData) {
  const projectId = Number(formData.get("projectId"));
  const chatId = String(formData.get("chatId") ?? "").trim();
  if (!projectId || !chatId) return;
  await q(
    `INSERT INTO project_chats (project_id, chat_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [projectId, chatId],
  );
  revalidatePath("/settings");
}

export async function unassignChat(projectId: number, chatId: string) {
  await q(`DELETE FROM project_chats WHERE project_id = $1 AND chat_id = $2`, [projectId, chatId]);
  revalidatePath("/settings");
}
