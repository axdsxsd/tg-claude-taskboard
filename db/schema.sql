-- TG Taskboard schema
-- Local Postgres: database `tg_taskboard`

-- ── Core config: projects, people, chats ─────────────────────────────

CREATE TABLE IF NOT EXISTS projects (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  color       TEXT DEFAULT '#4f46e5',      -- accent for dashboard column
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS people (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,               -- display name I choose
  tg_user_id   BIGINT UNIQUE,               -- telegram numeric id (filled on first seen)
  tg_username  TEXT,                        -- @handle without @
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A telegram chat (group or private). One chat can serve several projects,
-- so mapping lives in project_chats (many-to-many).
CREATE TABLE IF NOT EXISTS chats (
  id          BIGINT PRIMARY KEY,           -- telegram chat/peer id
  title       TEXT,                         -- group title or person name
  kind        TEXT NOT NULL DEFAULT 'group',-- 'group' | 'private'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_chats (
  project_id  INT  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chat_id     BIGINT NOT NULL REFERENCES chats(id)  ON DELETE CASCADE,
  PRIMARY KEY (project_id, chat_id)
);

-- Which people belong to which project (helps the classifier attribute tasks).
CREATE TABLE IF NOT EXISTS project_people (
  project_id  INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  person_id   INT NOT NULL REFERENCES people(id)   ON DELETE CASCADE,
  PRIMARY KEY (project_id, person_id)
);

-- ── Ingested raw messages ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS messages (
  id            BIGSERIAL PRIMARY KEY,
  chat_id       BIGINT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  tg_message_id BIGINT NOT NULL,
  sender_tg_id  BIGINT,
  sender_name   TEXT,
  text          TEXT,
  -- media files attached to this message
  -- [{ type:'image'|'video'|'audio'|'doc', path, mime, thumb?, transcript? }]
  media         JSONB NOT NULL DEFAULT '[]',
  tg_date       TIMESTAMPTZ,
  processed     BOOLEAN NOT NULL DEFAULT false,   -- classifier handled it?
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chat_id, tg_message_id)
);

CREATE INDEX IF NOT EXISTS idx_messages_unprocessed
  ON messages (processed) WHERE processed = false;

-- ── Tasks (the dashboard) ────────────────────────────────────────────

-- status is an ordered pipeline; kept as text so it's easy to extend
--   not_started → in_progress → done → tested → deployed
--   → reported → prod → prod_verified
CREATE TABLE IF NOT EXISTS tasks (
  id                 SERIAL PRIMARY KEY,
  project_id         INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  from_person_id     INT REFERENCES people(id) ON DELETE SET NULL,
  title              TEXT NOT NULL,
  summary            TEXT,                       -- what needs doing, in my words
  status             TEXT NOT NULL DEFAULT 'not_started',
  source_message_id  BIGINT REFERENCES messages(id) ON DELETE SET NULL,
  archived           BOOLEAN NOT NULL DEFAULT false,
  tz                 TEXT,                       -- cached "ТЗ для агента" (regenerated only on a new task_update)
  tz_at              TIMESTAMPTZ,                -- when tz was generated/edited; stale if a task_update is newer
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks (project_id) WHERE archived = false;

-- Timeline of updates the classifier attached to a task (from later messages).
CREATE TABLE IF NOT EXISTS task_updates (
  id          SERIAL PRIMARY KEY,
  task_id     INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  message_id  BIGINT REFERENCES messages(id) ON DELETE SET NULL,
  note        TEXT NOT NULL,                -- classifier's summary of the update
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Media pinned to a task (screenshots/videos) so the dashboard can show them.
CREATE TABLE IF NOT EXISTS task_media (
  id          SERIAL PRIMARY KEY,
  task_id     INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  message_id  BIGINT REFERENCES messages(id) ON DELETE SET NULL,
  type        TEXT NOT NULL,               -- 'image' | 'video'
  path        TEXT NOT NULL,               -- relative path under /media
  thumb       TEXT,                        -- optional poster/thumbnail path
  transcript  TEXT,                        -- for video: whisper transcript
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
