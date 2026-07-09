"use client";

import { useState, useEffect, useRef, useTransition, type CSSProperties } from "react";
import {
  GripVertical, Image as ImageIcon, MessageSquare, Search, X, Archive, Trash2, Play, Pause, ChevronDown, ExternalLink, Sparkles,
} from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { STATUSES } from "@/lib/status";
import { ACCENT, hexA, initials, avatarStyle, tagStyle, plural, tgLink } from "@/lib/ui";
import type { Project, Task, SourceMessage } from "@/lib/types";
import { setStatus as setStatusAction, archiveTask, markSeen, toggleReported, deleteTask } from "@/app/actions";

export function BoardApp({ projects, tasks: initial }: { projects: Project[]; tasks: Task[] }) {
  const [tasks, setTasks] = useState<Task[]>(initial);
  const [filter, setFilter] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ type: string; path: string } | null>(null);
  const [tzTask, setTzTask] = useState<Task | null>(null);
  const [, startTransition] = useTransition();

  const projById = new Map(projects.map((p) => [p.id, p]));
  const q = query.trim().toLowerCase();
  const matchQ = (t: Task) =>
    !q ||
    t.title.toLowerCase().includes(q) ||
    (t.summary ?? "").toLowerCase().includes(q) ||
    (t.from_name ?? "").toLowerCase().includes(q);

  const visible = tasks.filter((t) => (filter ? t.project_id === filter : true) && matchQ(t));
  const boardTitle = filter ? projById.get(filter)?.name ?? "Задачи" : "Все задачи";
  const showTag = filter === null;
  const sel = selected != null ? tasks.find((t) => t.id === selected) ?? null : null;

  function applyStatus(id: number, st: string) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: st } : t)));
    startTransition(() => setStatusAction(id, st));
  }
  function archive(id: number) {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setSelected((s) => (s === id ? null : s));
    startTransition(() => archiveTask(id));
  }
  function remove(id: number) {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setSelected((s) => (s === id ? null : s));
    startTransition(() => deleteTask(id));
  }
  function toggleRep(id: number, which: "dev" | "prod", value: boolean) {
    const col = which === "dev" ? "reported_dev" : "reported_prod";
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, [col]: value } : t)));
    startTransition(() => toggleReported(id, which, value));
  }
  function drop(col: string) {
    if (draggingId != null) applyStatus(draggingId, col);
    setDraggingId(null);
    setOverCol(null);
  }
  function openTask(id: number) {
    setSelected(id);
    const t = tasks.find((x) => x.id === id);
    if (t?.has_unseen) {
      setTasks((prev) => prev.map((x) => (x.id === id ? { ...x, has_unseen: false } : x)));
      startTransition(() => markSeen(id));
    }
  }

  return (
    <div style={{ height: "100vh", display: "flex", overflow: "hidden", fontSize: 14, letterSpacing: "-0.003em" }}>
      <Sidebar active="board">
        <div style={{ padding: "14px 20px 6px", fontSize: 10.5, fontWeight: 600, letterSpacing: "0.09em", textTransform: "uppercase", color: "#54565f" }}>
          Проекты
        </div>
        <div className="tb-scroll" style={{ flex: 1, overflowY: "auto", padding: "0 10px 12px", display: "flex", flexDirection: "column", gap: 1 }}>
          <FilterRow
            active={filter === null}
            onClick={() => setFilter(null)}
            dot="#54565f"
            square
            count={tasks.length}
            unseen={tasks.some((t) => t.has_unseen)}
          >
            Все задачи
          </FilterRow>
          {projects.map((p) => (
            <FilterRow
              key={p.id}
              active={filter === p.id}
              onClick={() => setFilter(p.id)}
              dot={p.color}
              square
              count={tasks.filter((t) => t.project_id === p.id).length}
              unseen={tasks.some((t) => t.project_id === p.id && t.has_unseen)}
            >
              {p.name}
            </FilterRow>
          ))}
        </div>
      </Sidebar>

      <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 16, padding: "15px 24px", borderBottom: "1px solid #17181e" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 650, letterSpacing: "-0.02em", color: "#f4f5f7", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {boardTitle}
            </h1>
            <span style={{ fontSize: 13, color: "#54565f", fontVariantNumeric: "tabular-nums" }}>{visible.length}</span>
          </div>
          <div style={{ marginLeft: "auto", position: "relative" }}>
            <span style={{ position: "absolute", top: "50%", left: 10, transform: "translateY(-50%)", pointerEvents: "none", color: "#54565f", lineHeight: 0 }}>
              <Search size={14} />
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск задач…"
              className="tb-input"
              style={{ width: 210, height: 33, padding: "0 11px 0 31px", fontSize: 13 }}
            />
          </div>
        </header>

        {projects.length === 0 ? (
          <div style={{ padding: 80, textAlign: "center", color: "#6b6d77" }}>
            Нет проектов. Создай их в{" "}
            <a href="/settings" style={{ color: ACCENT }}>
              Настройках
            </a>
            .
          </div>
        ) : (
          <div className="tb-scroll" style={{ flex: 1, overflow: "auto", padding: "18px 24px" }}>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start", minHeight: "100%" }}>
              {STATUSES.map((st) => {
                const colTasks = visible.filter((t) => t.status === st.key);
                const isOver = overCol === st.key;
                return (
                  <div key={st.key} style={{ width: 278, flexShrink: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 4px 10px" }}>
                      <span style={{ width: 9, height: 9, borderRadius: 999, background: st.color }} />
                      <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", color: "#9a9ca6" }}>{st.label}</span>
                      <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, color: "#5c5e68", background: "#16171d", border: "1px solid #212228", borderRadius: 999, minWidth: 20, textAlign: "center", padding: "1px 6px" }}>
                        {colTasks.length}
                      </span>
                    </div>
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (overCol !== st.key) setOverCol(st.key);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol((c) => (c === st.key ? null : c));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        drop(st.key);
                      }}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 9,
                        minHeight: 70,
                        padding: 7,
                        borderRadius: 14,
                        border: "1px solid transparent",
                        background: isOver ? hexA(ACCENT, 0.09) : "#0d0e12",
                        boxShadow: isOver ? `inset 0 0 0 1px ${hexA(ACCENT, 0.55)}` : "none",
                        transition: "background .12s, box-shadow .12s",
                      }}
                    >
                      {colTasks.map((t) => (
                        <TaskCard
                          key={t.id}
                          task={t}
                          project={projById.get(t.project_id)}
                          showTag={showTag}
                          dragging={draggingId === t.id}
                          onOpen={() => openTask(t.id)}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            setDraggingId(t.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setOverCol(null);
                          }}
                        />
                      ))}
                      {colTasks.length === 0 && (
                        <div style={{ padding: "14px 8px", textAlign: "center", fontSize: 11.5, color: "#3f414a" }}>пусто</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {sel && (
        <Drawer
          task={sel}
          project={projById.get(sel.project_id)}
          onClose={() => setSelected(null)}
          onStatus={(st) => applyStatus(sel.id, st)}
          onArchive={() => archive(sel.id)}
          onDelete={() => remove(sel.id)}
          onToggleReported={(which, value) => toggleRep(sel.id, which, value)}
          onOpenMedia={(m) => setLightbox(m)}
          onGenerateTz={() => setTzTask(sel)}
        />
      )}

      {lightbox && <Lightbox media={lightbox} onClose={() => setLightbox(null)} />}
      {tzTask && <TzModal task={tzTask} onClose={() => setTzTask(null)} />}
    </div>
  );
}

function TzModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dirty = useRef(false);

  // force=false → return the stored ТЗ (regenerate only if missing or a new
  // task_update landed); force=true → the "Регенерировать" button.
  const load = (force: boolean) => {
    setLoading(true);
    setError(null);
    fetch("/api/generate-tz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: task.id, force }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.tz !== undefined && !d.error) {
          setText(d.tz);
          dirty.current = false;
        } else setError(d.error || "не удалось сформировать");
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  };

  // persist manual edits so reopening shows them instead of regenerating
  const handleClose = () => {
    if (dirty.current) {
      fetch("/api/generate-tz", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: task.id, tz: text }),
      }).catch(() => {});
    }
    onClose();
  };

  useEffect(() => {
    load(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && handleClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      onClick={handleClose}
      style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(6,7,10,0.7)", display: "flex", alignItems: "center", justifyContent: "center", padding: 28, animation: "tbFadeIn .14s ease" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: 960, maxWidth: "94vw", height: "84vh", maxHeight: "92vh", display: "flex", flexDirection: "column", background: "#0d0e13", border: "1px solid #1c1d24", borderRadius: 14, boxShadow: "0 24px 70px rgba(0,0,0,0.6)" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid #17181e" }}>
          <span style={{ fontSize: 14, fontWeight: 650, color: "#f4f5f7" }}>ТЗ для агента</span>
          <span style={{ fontSize: 12.5, color: "#6b6d77", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{task.title}</span>
          <button onClick={handleClose} className="tb-iconbtn" style={{ marginLeft: "auto", lineHeight: 0 }}>
            <X size={17} />
          </button>
        </div>

        <div style={{ flex: 1, overflow: "auto", padding: 18, display: "flex" }}>
          {loading ? (
            <div style={{ margin: "auto", padding: "40px 0", textAlign: "center", color: "#8a8c96", fontSize: 13 }}>Claude собирает ТЗ…</div>
          ) : error ? (
            <div style={{ padding: 16, color: "#f43f5e", fontSize: 13 }}>{error}</div>
          ) : (
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                dirty.current = true;
              }}
              className="tb-field"
              style={{ width: "100%", height: "100%", minHeight: 400, padding: 14, fontSize: 14, lineHeight: 1.6, resize: "none", fontFamily: "inherit" }}
            />
          )}
        </div>

        <div style={{ display: "flex", gap: 8, padding: "12px 18px", borderTop: "1px solid #17181e" }}>
          <button onClick={() => load(true)} className="tb-secondary" disabled={loading}>
            Регенерировать
          </button>
          <button onClick={copy} className="tb-primary" disabled={loading || !text} style={{ marginLeft: "auto" }}>
            {copied ? "Скопировано ✓" : "Скопировать"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Lightbox({ media, onClose }: { media: { type: string; path: string }; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(4,5,8,0.88)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        animation: "tbFadeIn .14s ease",
      }}
    >
      <button onClick={onClose} title="Закрыть" className="tb-iconbtn" style={{ position: "fixed", top: 16, right: 16, lineHeight: 0 }}>
        <X size={22} />
      </button>
      {media.type === "image" ? (
        <img
          src={`/media/${media.path}`}
          alt=""
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: "94vw", maxHeight: "92vh", borderRadius: 10, objectFit: "contain", boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}
        />
      ) : (
        <video
          src={`/media/${media.path}`}
          controls
          autoPlay
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: "94vw", maxHeight: "92vh", borderRadius: 10, boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}
        />
      )}
    </div>
  );
}

function FilterRow({
  active,
  onClick,
  dot,
  square,
  count,
  unseen,
  children,
}: {
  active: boolean;
  onClick: () => void;
  dot: string;
  square?: boolean;
  count: number;
  unseen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button onClick={onClick} className={`tb-filter${active ? " active" : ""}`}>
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: square ? 2 : 999,
          background: dot,
          flexShrink: 0,
          transition: "box-shadow .14s ease",
          boxShadow: active && square ? `0 0 0 3px ${hexA(dot, 0.18)}` : "none",
        }}
      />
      <span style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{children}</span>
      {unseen && <span className="tb-newdot" style={{ width: 6, height: 6 }} />}
      <span style={{ fontSize: 11, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: active ? "#a7a9b2" : "#54565f" }}>{count}</span>
    </button>
  );
}

function TaskCard({
  task,
  project,
  showTag,
  dragging,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  task: Task;
  project?: Project;
  showTag: boolean;
  dragging: boolean;
  onOpen: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}) {
  const wrap: CSSProperties = dragging ? { opacity: 0.5, transform: "rotate(1.5deg) scale(1.02)" } : {};
  return (
    <div className="tb-cardwrap" draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} style={wrap}>
      <div className="tb-card">
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <span title="Перетащить" className="tb-grip" style={{ marginTop: 1, flexShrink: 0, lineHeight: 0 }}>
            <GripVertical size={14} />
          </span>
          <h3 style={{ flex: 1, margin: 0, fontSize: 13, fontWeight: 600, lineHeight: 1.35, color: "#eceef2" }}>{task.title}</h3>
          {task.has_unseen && <span className="tb-newdot" title="Новое из Telegram" style={{ marginTop: 5 }} />}
        </div>
        <div style={{ marginTop: 9, paddingLeft: 22, display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          {showTag && project && <span style={tagStyle(project.color)}>{project.name}</span>}
          {task.media.length > 0 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "#6b6d77" }}>
              <ImageIcon size={12} />
              {task.media.length}
            </span>
          )}
          {task.updates.length > 0 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "#6b6d77" }}>
              <MessageSquare size={12} />
              {task.updates.length}
            </span>
          )}
          {task.reported_dev && <RepFlag color="#38bdf8">дев</RepFlag>}
          {task.reported_prod && <RepFlag color="#22c55e">прод</RepFlag>}
          {task.from_name && (
            <span style={{ marginLeft: "auto", lineHeight: 0 }}>
              <Avatar name={task.from_name} src={task.from_avatar} size={18} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// Clean up the raw linked messages: drop empties, collapse forwarded duplicates
// (same text kept once — the earliest, i.e. the original, wins since sorted by date).
function dedupMessages(msgs: SourceMessage[]): SourceMessage[] {
  const seen = new Set<string>();
  return msgs.filter((m) => {
    const hasContent = (m.text && m.text.trim()) || m.media.length > 0;
    if (!hasContent) return false;
    const key = (m.text || "").trim().toLowerCase();
    if (key) {
      if (seen.has(key)) return false;
      seen.add(key);
    }
    return true;
  });
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function Avatar({ name, src, size }: { name: string | null; src: string | null; size: number }) {
  if (src)
    return (
      <img
        className="tb-avatar"
        src={`/media/${src}`}
        alt=""
        style={{ width: size, height: size, borderRadius: 999, objectFit: "cover", flexShrink: 0, display: "block" }}
      />
    );
  return (
    <span className="tb-avatar" style={avatarStyle(name ?? "?", size)}>
      {initials(name)}
    </span>
  );
}

function RepFlag({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        fontSize: 10,
        fontWeight: 600,
        padding: "1px 6px",
        borderRadius: 999,
        border: `1px solid ${color}55`,
        color,
        background: `${color}18`,
      }}
    >
      ✓ {children}
    </span>
  );
}

function ReportChip({
  active,
  color,
  onClick,
  children,
}: {
  active: boolean;
  color: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="tb-pill"
      style={
        {
          ["--c" as string]: color,
          ...(active ? { borderColor: `${color}99`, background: `${color}22`, color: "#f2f3f5" } : {}),
        } as CSSProperties
      }
    >
      <span style={{ width: 8, height: 8, borderRadius: 999, background: active ? color : "#3a3b44", flexShrink: 0 }} />
      {children}
    </button>
  );
}

function Drawer({
  task,
  project,
  onClose,
  onStatus,
  onArchive,
  onDelete,
  onToggleReported,
  onOpenMedia,
  onGenerateTz,
}: {
  task: Task;
  project?: Project;
  onClose: () => void;
  onStatus: (st: string) => void;
  onArchive: () => void;
  onDelete: () => void;
  onToggleReported: (which: "dev" | "prod", value: boolean) => void;
  onOpenMedia: (m: { type: string; path: string }) => void;
  onGenerateTz: () => void;
}) {
  const [showMsgs, setShowMsgs] = useState(false);
  const histMsgs = dedupMessages(task.source_messages);
  const sectionLabel: CSSProperties = { fontSize: 10.5, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#54565f", marginBottom: 8 };
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 40, background: "rgba(6,7,10,0.55)", animation: "tbFadeIn .16s ease" }} />
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          zIndex: 41,
          width: 432,
          maxWidth: "92vw",
          background: "#0d0e13",
          borderLeft: "1px solid #1c1d24",
          boxShadow: "-24px 0 60px rgba(0,0,0,0.5)",
          display: "flex",
          flexDirection: "column",
          animation: "tbDrawerIn .2s cubic-bezier(.22,.61,.36,1)",
        }}
      >
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid #17181e" }}>
          {project && <span style={tagStyle(project.color)}>{project.name}</span>}
          {task.from_name && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "#8a8c96" }}>
              <Avatar name={task.from_name} src={task.from_avatar} size={20} />от {task.from_name}
            </span>
          )}
          <button
            onClick={() => {
              if (window.confirm("Удалить задачу навсегда? Это действие необратимо.")) onDelete();
            }}
            title="Удалить"
            className="tb-archive"
            style={{ marginLeft: "auto" }}
          >
            <Trash2 size={14} />
            Удалить
          </button>
          <button onClick={onArchive} title="В архив" className="tb-archive">
            <Archive size={14} />
            Архив
          </button>
          <button onClick={onClose} title="Закрыть" className="tb-iconbtn" style={{ lineHeight: 0 }}>
            <X size={17} />
          </button>
        </div>

        <div className="tb-scroll" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px" }}>
          <h2 style={{ margin: "0 0 14px", fontSize: 19, fontWeight: 650, lineHeight: 1.3, letterSpacing: "-0.015em", color: "#f4f5f7" }}>{task.title}</h2>

          <button onClick={onGenerateTz} className="tb-primary" style={{ marginBottom: 20 }}>
            <Sparkles size={15} /> Сформировать ТЗ
          </button>

          <div style={sectionLabel}>Статус</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 22 }}>
            {STATUSES.map((s) => {
              const on = s.key === task.status;
              return (
                <button
                  key={s.key}
                  onClick={() => onStatus(s.key)}
                  className="tb-pill"
                  style={{
                    ["--c" as string]: s.color,
                    ...(on
                      ? { borderColor: hexA(s.color, 0.6), background: hexA(s.color, 0.16), color: "#f2f3f5" }
                      : {}),
                  } as CSSProperties}
                >
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: s.color, flexShrink: 0 }} />
                  {s.label}
                </button>
              );
            })}
          </div>

          <div style={sectionLabel}>Отписал коллеге/менеджеру</div>
          <div style={{ display: "flex", gap: 6, marginBottom: 22 }}>
            <ReportChip active={task.reported_dev} color="#38bdf8" onClick={() => onToggleReported("dev", !task.reported_dev)}>
              что на деве
            </ReportChip>
            <ReportChip active={task.reported_prod} color="#22c55e" onClick={() => onToggleReported("prod", !task.reported_prod)}>
              что на проде
            </ReportChip>
          </div>

          {task.summary && (
            <>
              <div style={sectionLabel}>Описание</div>
              <p style={{ margin: "0 0 22px", fontSize: 14, lineHeight: 1.6, color: "#b6b8c0" }}>{task.summary}</p>
            </>
          )}

          {task.media.length > 0 && (
            <>
              <div style={sectionLabel}>Скриншоты · {task.media.length}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8, marginBottom: 22 }}>
                {task.media.map((m, i) =>
                  m.type === "image" ? (
                    <button key={i} onClick={() => onOpenMedia(m)} className="tb-shot" style={{ padding: 0, border: 0, cursor: "zoom-in" }}>
                      <img src={`/media/${m.path}`} alt="" style={{ aspectRatio: "16 / 10", objectFit: "cover" }} />
                    </button>
                  ) : (
                    <button
                      key={i}
                      onClick={() => onOpenMedia(m)}
                      className="tb-shot"
                      style={{ gridColumn: "span 2", padding: 0, border: 0, cursor: "pointer", position: "relative" }}
                    >
                      <video src={`/media/${m.path}`} preload="metadata" muted style={{ pointerEvents: "none" }} />
                      <span
                        style={{
                          position: "absolute",
                          inset: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "rgba(0,0,0,0.28)",
                        }}
                      >
                        <Play size={34} fill="#fff" color="#fff" />
                      </span>
                    </button>
                  ),
                )}
              </div>
            </>
          )}

          {task.updates.length > 0 && (
            <>
              <div style={sectionLabel}>
                Обновления · {task.updates.length} обновлени{plural(task.updates.length)}
              </div>
              <ul style={{ margin: 0, padding: "0 0 0 14px", listStyle: "none", borderLeft: "1px solid #23242c", display: "flex", flexDirection: "column", gap: 12 }}>
                {task.updates.map((u, i) => (
                  <li key={i} style={{ position: "relative", fontSize: 13, lineHeight: 1.5, color: "#a6a8b2" }}>
                    <span style={{ position: "absolute", left: -18, top: 5, width: 7, height: 7, borderRadius: 999, background: "#3a3b44", boxShadow: "0 0 0 3px #0d0e13" }} />
                    {u.note}
                  </li>
                ))}
              </ul>
            </>
          )}

          {histMsgs.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <button
                onClick={() => setShowMsgs((v) => !v)}
                style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: 0, cursor: "pointer", ...sectionLabel, marginBottom: showMsgs ? 12 : 0 }}
              >
                <MessageSquare size={12} />
                Сообщения из ТГ · {histMsgs.length}
                <ChevronDown size={13} style={{ transition: "transform .15s", transform: showMsgs ? "rotate(180deg)" : "none" }} />
              </button>
              {showMsgs && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {histMsgs.map((m, i) => (
                    <div key={i} style={{ border: "1px solid #1e1f26", borderRadius: 10, padding: "9px 11px", background: "#101116" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: m.text || m.media.length ? 6 : 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#cdcfd6" }}>{m.sender}</span>
                        <span style={{ fontSize: 11, color: "#54565f" }}>{fmtDate(m.at)}</span>
                        <a
                          href={tgLink(m.chat_id, m.tg_message_id)}
                          title="Открыть в Telegram"
                          style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "#7c7e88" }}
                        >
                          <ExternalLink size={12} /> Telegram
                        </a>
                      </div>
                      {m.text && <div style={{ fontSize: 12.5, lineHeight: 1.45, color: "#9a9ca6", whiteSpace: "pre-wrap" }}>{m.text}</div>}
                      {m.media.length > 0 && (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: m.text ? 7 : 0 }}>
                          {m.media.map((md, j) =>
                            md.type === "image" ? (
                              <button
                                key={j}
                                onClick={() => onOpenMedia(md)}
                                style={{ padding: 0, border: "1px solid #262730", borderRadius: 8, overflow: "hidden", cursor: "zoom-in", background: "none", lineHeight: 0 }}
                              >
                                <img src={`/media/${md.path}`} alt="" style={{ width: 84, height: 60, objectFit: "cover", display: "block" }} />
                              </button>
                            ) : md.type === "audio" ? (
                              <VoicePlayer key={j} src={`/media/${md.path}`} transcript={md.transcript} />
                            ) : (
                              <button
                                key={j}
                                onClick={() => onOpenMedia(md)}
                                style={{ width: 84, height: 60, padding: 0, border: "1px solid #262730", borderRadius: 8, cursor: "pointer", background: "#0a0b0f", display: "flex", alignItems: "center", justifyContent: "center" }}
                              >
                                <Play size={20} fill="#fff" color="#fff" />
                              </button>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// Telegram-style inline voice player: round play/pause, seekable track, time,
// and an optional expandable whisper transcript.
function VoicePlayer({ src, transcript }: { src: string; transcript: string | null }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [showText, setShowText] = useState(false);

  const fmt = (s: number) => {
    if (!isFinite(s) || s < 0) return "0:00";
    const m = Math.floor(s / 60);
    const ss = Math.floor(s % 60).toString().padStart(2, "0");
    return `${m}:${ss}`;
  };
  const pct = dur ? (cur / dur) * 100 : 0;
  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) a.pause();
    else a.play();
  };

  return (
    <div style={{ flexBasis: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "7px 14px 7px 7px", background: "#17181e", border: "1px solid #262730", borderRadius: 22, width: 288, maxWidth: "100%" }}>
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCur(0);
            if (audioRef.current) audioRef.current.currentTime = 0;
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            if (isFinite(t)) setCur(t);
          }}
          onLoadedMetadata={(e) => {
            const a = e.currentTarget;
            // Telegram .ogg voices ship without a duration header → duration is
            // Infinity. Nudging currentTime to the end forces the browser to
            // compute the real duration (arrives via onDurationChange).
            if (isFinite(a.duration)) setDur(a.duration);
            else a.currentTime = 1e101;
          }}
          onDurationChange={(e) => {
            const a = e.currentTarget;
            if (isFinite(a.duration)) {
              setDur(a.duration);
              // the duration nudge parks currentTime at the end — rewind it
              if (a.currentTime >= a.duration - 0.05) {
                a.currentTime = 0;
                setCur(0);
              }
            }
          }}
        />
        <button
          onClick={toggle}
          style={{ flex: "0 0 auto", width: 34, height: 34, borderRadius: "50%", border: "none", cursor: "pointer", background: ACCENT, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          {playing ? <Pause size={15} fill="#fff" /> : <Play size={15} fill="#fff" style={{ marginLeft: 2 }} />}
        </button>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
          <div
            onClick={(e) => {
              const a = audioRef.current;
              if (!a || !isFinite(dur) || dur <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const p = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              a.currentTime = p * dur;
              setCur(a.currentTime);
            }}
            style={{ height: 4, borderRadius: 2, background: "#33343c", cursor: "pointer", position: "relative" }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct}%`, background: ACCENT, borderRadius: 2 }} />
            <div style={{ position: "absolute", left: `${pct}%`, top: "50%", transform: "translate(-50%,-50%)", width: 11, height: 11, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.4)" }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "#8a8c96", fontVariantNumeric: "tabular-nums" }}>{fmt(cur > 0 ? cur : dur)}</span>
            {transcript && transcript.trim() && (
              <button
                onClick={() => setShowText((v) => !v)}
                style={{ marginLeft: "auto", background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 11, color: "#7c7e88" }}
              >
                {showText ? "скрыть текст" : "текст"}
              </button>
            )}
          </div>
        </div>
      </div>
      {showText && transcript && (
        <div style={{ fontSize: 12, lineHeight: 1.5, color: "#9a9ca6", background: "#101116", border: "1px solid #1e1f26", borderRadius: 8, padding: "8px 10px", whiteSpace: "pre-wrap", maxWidth: 460 }}>
          {transcript}
        </div>
      )}
    </div>
  );
}
