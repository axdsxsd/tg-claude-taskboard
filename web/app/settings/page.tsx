import { q } from "@/lib/db";
import { createProject, deleteProject, assignChat, unassignChat } from "@/app/actions";
import { Sidebar } from "@/components/Sidebar";
import { hexA } from "@/lib/ui";
import { User, Users, Trash2, Plus, ChevronDown } from "lucide-react";

export const dynamic = "force-dynamic";

function chatWord(n: number) {
  return n === 1 ? "чат" : n >= 2 && n <= 4 ? "чата" : "чатов";
}

export default async function Settings() {
  const projects = await q<{ id: number; name: string; color: string }>(`SELECT id, name, color FROM projects ORDER BY id`);
  const chats = await q<{ id: string; title: string; kind: string }>(`SELECT id::text, title, kind FROM chats ORDER BY kind, title`);
  const links = await q<{ project_id: number; chat_id: string; title: string; kind: string }>(
    `SELECT pc.project_id, pc.chat_id::text, c.title, c.kind FROM project_chats pc JOIN chats c ON c.id = pc.chat_id ORDER BY c.title`,
  );
  const byProject = (pid: number) => links.filter((l) => l.project_id === pid);

  return (
    <div style={{ height: "100vh", display: "flex", overflow: "hidden", fontSize: 14, letterSpacing: "-0.003em" }}>
      <Sidebar active="settings" />

      <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header style={{ flexShrink: 0, display: "flex", alignItems: "baseline", gap: 10, padding: "15px 24px", borderBottom: "1px solid #17181e" }}>
          <h1 style={{ margin: 0, fontSize: 17, fontWeight: 650, letterSpacing: "-0.02em", color: "#f4f5f7" }}>Настройки</h1>
          <span style={{ fontSize: 13, color: "#54565f" }}>проекты и привязки чатов</span>
        </header>

        <div className="tb-scroll" style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ maxWidth: 760, margin: "0 auto", padding: "26px 24px 60px" }}>
            <form action={createProject} style={{ display: "flex", gap: 8, marginBottom: 26 }}>
              <input
                name="name"
                required
                placeholder="Название нового проекта"
                className="tb-field"
                style={{ flex: 1, maxWidth: 340, height: 38, padding: "0 13px", fontSize: 13.5 }}
              />
              <button type="submit" className="tb-primary">
                <Plus size={15} strokeWidth={2.3} /> Создать проект
              </button>
            </form>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {projects.map((p) => {
                const pc = byProject(p.id);
                return (
                  <div key={p.id} style={{ background: "#111218", border: "1px solid #212228", borderRadius: 14, padding: "16px 17px", boxShadow: "0 1px 2px rgba(0,0,0,0.3)" }}>
                    <div style={{ display: "flex", alignItems: "center", marginBottom: 13 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 9, fontWeight: 600, fontSize: 14.5, color: "#eceef2" }}>
                        <span style={{ width: 10, height: 10, borderRadius: 3, background: p.color, boxShadow: `0 0 0 3px ${hexA(p.color, 0.16)}` }} />
                        {p.name}
                      </span>
                      <span style={{ marginLeft: 10, fontSize: 12, color: "#54565f" }}>
                        {pc.length} {chatWord(pc.length)}
                      </span>
                      <form action={deleteProject.bind(null, p.id)} style={{ marginLeft: "auto" }}>
                        <button type="submit" className="tb-ghost">
                          <Trash2 size={14} /> Удалить
                        </button>
                      </form>
                    </div>

                    <div style={{ border: "1px solid #212228", borderRadius: 10, overflow: "hidden", background: "#0d0e12" }}>
                      {pc.length === 0 && <p style={{ margin: 0, padding: "11px 13px", fontSize: 13, color: "#6b6d78" }}>Нет привязанных чатов</p>}
                      {pc.map((c, i) => (
                        <div key={c.chat_id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 13px", borderTop: i === 0 ? "none" : "1px solid #1b1c22" }}>
                          <span style={{ color: "#7c7e88", lineHeight: 0, flexShrink: 0 }}>
                            {c.kind === "private" ? <User size={15} /> : <Users size={15} />}
                          </span>
                          <span style={{ flex: 1, fontSize: 13, color: "#d3d5db" }}>{c.title}</span>
                          <span style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 11, color: "#5c5e68" }}>{c.chat_id}</span>
                          <form action={unassignChat.bind(null, p.id, c.chat_id)}>
                            <button type="submit" className="tb-unassign">
                              Отвязать
                            </button>
                          </form>
                        </div>
                      ))}
                    </div>

                    <form action={assignChat} style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <div style={{ position: "relative", flex: 1 }}>
                        <select
                          name="chatId"
                          required
                          defaultValue=""
                          className="tb-field"
                          style={{ appearance: "none", WebkitAppearance: "none", width: "100%", height: 36, padding: "0 30px 0 12px", fontSize: 13, cursor: "pointer" }}
                        >
                          <option value="" disabled>
                            Добавить чат…
                          </option>
                          {chats.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.kind === "private" ? "👤 " : "👥 "}
                              {c.title} ({c.id})
                            </option>
                          ))}
                        </select>
                        <span style={{ position: "absolute", top: "50%", right: 11, transform: "translateY(-50%)", pointerEvents: "none", color: "#6b6d78", lineHeight: 0 }}>
                          <ChevronDown size={14} />
                        </span>
                      </div>
                      <button type="submit" className="tb-secondary">
                        Привязать
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>

            <p style={{ margin: "22px 0 0", fontSize: 12, color: "#5c5e68" }}>
              Список чатов пополняется командой{" "}
              <code style={{ fontFamily: "ui-monospace, Menlo, monospace", background: "#16171d", border: "1px solid #212228", borderRadius: 5, padding: "1px 5px", fontSize: 11, color: "#9a9ca6" }}>yarn dialogs</code>. В пуле: {chats.length}.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
