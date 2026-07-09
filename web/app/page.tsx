import { q } from "@/lib/db";
import { BoardApp } from "@/components/BoardApp";
import type { Project, Task } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Page() {
  const projects = await q<Project>(`SELECT id, name, color FROM projects ORDER BY id`);

  const tasks = await q<Task>(
    `SELECT t.id, t.project_id, t.title, t.summary, t.status, t.has_unseen,
            t.reported_dev, t.reported_prod,
            p.name AS project_name, p.color, ppl.name AS from_name, ppl.avatar_path AS from_avatar,
            COALESCE(m.media,'[]') AS media, COALESCE(u.updates,'[]') AS updates,
            COALESCE(sm.msgs,'[]') AS source_messages
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN people ppl ON ppl.id = t.from_person_id
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object('type',type,'path',path,'transcript',transcript) ORDER BY id) AS media
         FROM task_media WHERE task_id = t.id) m ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object('note',note,'at',created_at) ORDER BY created_at) AS updates
         FROM task_updates WHERE task_id = t.id) u ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
                  'tg_message_id', m2.tg_message_id, 'chat_id', m2.chat_id::text,
                  'sender', m2.sender_name, 'text', m2.text, 'at', m2.tg_date, 'media', m2.media
                ) ORDER BY m2.tg_date) AS msgs
         FROM messages m2 JOIN task_messages tm ON tm.message_id = m2.id
         WHERE tm.task_id = t.id
       ) sm ON true
      WHERE t.archived = false
      ORDER BY t.updated_at DESC`,
  );

  return <BoardApp projects={projects} tasks={tasks} />;
}
