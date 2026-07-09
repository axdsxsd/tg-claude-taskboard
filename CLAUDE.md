# CLAUDE.md

Guidance for working in this repo. Read this before making changes.

## Что это

**TG Taskboard** — личная система для одного разработчика («владелец доски»). Слушает
выбранные Telegram-чаты **твоим аккаунтом** (не бот, а user-session через GramJS),
прогоняет новые сообщения через **Claude CLI** (`claude -p`, на Max-подписке, без API-биллинга)
и раскладывает задачи по проектам на локальной канбан-доске. Скрины/видео/войсы из чата
подтягиваются к задаче; из видео/войсов опционально берётся текст через whisper.

Всё локальное: локальный Postgres (`tg_taskboard`), локальная папка `media/`, локальный
Next.js-дашборд. Нет облака, нет деплоя, нет аутентификации в вебе — это single-user tool.

## Структура

```
worker/   — GramJS-слушатель + классификатор (claude -p) + скачивание медиа  (Node, tsx, ESM)
web/      — Next.js 15 дашборд (App Router, канбан по проектам)               (порт 4321)
db/       — schema.sql (см. предупреждение ниже про дрейф схемы)
media/    — скачанные файлы, расшарены между worker и web (в .gitignore, кроме .gitkeep)
design/   — статические HTML-макеты (reference.html, taskboard.html), не часть сборки
```

Два независимых пакета (`worker/`, `web/`), у каждого свой `package.json`, `yarn.lock`,
`tsconfig.json`, `.env`. Общего корневого package.json нет. **Пакетный менеджер — yarn.**

## Команды

Worker (`cd worker`):
```bash
yarn dev            # tsx watch src/index.ts — слушатель + цикл классификации (основной процесс)
yarn start          # то же без watch
yarn tg-login       # разовый интерактивный логин в Telegram → печатает TG_SESSION
yarn dialogs        # синк списка чатов в таблицу chats (для выбора в дашборде)
yarn resolve <@h..> # резолв @username/имён в chat id → upsert в chats
yarn backfill <chatId> [limit]  # затянуть последние N сообщений чата (worker должен быть ОСТАНОВЛЕН)
yarn backfill-transcripts [--reprocess]  # транскрибировать уже скачанное медиа (см. Whisper ниже)
yarn reprocess-all  # прогнать ВСЕ processed=false через классификатор одним проходом (worker должен быть ОСТАНОВЛЕН)
```

**Полный ребилд доски** (пересоздать задачи с нуля): бэкап → `TRUNCATE tasks RESTART IDENTITY CASCADE`
→ `UPDATE messages SET processed=false` → дать worker'у тик (или `yarn reprocess-all` при остановленном
worker). Бэкап: `pg_dump tg_taskboard --data-only --table=tasks --table=task_updates --table=task_media`.

Web (`cd web`):
```bash
yarn dev            # next dev -p 4321  → http://localhost:4321
yarn build          # next build
yarn start          # next start -p 4321
```

Тестов нет. Линтера/форматтера в конфиге нет. Проверка типов — через `tsc`
(worker без emit-скрипта; web через `next build`). Git-репозиторий не инициализирован.

## Как это работает (поток данных)

1. **Ingest** (`worker/src/index.ts` + `ingest.ts`): `client.addEventHandler(NewMessage)` ловит
   каждое входящее сообщение. Если чат в `trackedChatIds` (= есть в `project_chats`) — сохраняем
   сырое сообщение в `messages` (идемпотентно по `UNIQUE(chat_id, tg_message_id)`), апсертим
   автора в `people`, тянем текст reply-сообщения для контекста, качаем медиа (`media.ts`).
2. **Loop** (`processor.ts` → `processUnprocessed`): каждые `POLL_INTERVAL_MS` (5 мин) берём
   **ВСЕ** `messages WHERE processed=false` (без лимита), группируем по чату, каждый чат гоним
   хронологически. `index.ts` держит guard от наложения тиков (`ticking`) — большой первый прогон
   не переедет сам себя.
3. **Classify** (`classifier.ts` → `classifyBatch`): на чат — батчами по `BATCH=60` сообщений на
   ОДИН вызов `claude -p --output-format json`. В промпте: сообщения батча (нумерованные), reply,
   транскрипты, пути к скринам, владелец, проекты чата (+ `repo_path`), открытые задачи. Открытые
   задачи перезагружаются между батчами → поздние батчи видят задачи, созданные ранними (контекст
   копится, статусы выводятся из переписки). Картинки → `--allowedTools Read`. Ответ — массив
   операций `new | update` (у `new` есть `ref` для ссылки внутри батча; у `update` — `target` = id
   задачи или `ref`).
4. **Apply** (`processor.ts` → `handleChat`): `new` → строка в `tasks`; `update` → запись в
   `task_updates` (+ опц. `status`). Сообщения линкуются к задаче через `task_messages`, медиа — в
   `task_media` (обе идемпотентно). Ставим `has_unseen=true`. Батч помечается `processed=true`
   (весь чат — при персистентной ошибке, чтобы не зациклиться). Полный ребилд доски — см. ниже.
5. **Dashboard** (`web/`): читает `tasks` напрямую из Postgres (server components,
   `export const dynamic = "force-dynamic"`), рисует канбан. Медиа отдаётся через API-роут
   `/media/[file]`, а не статикой.

Классификатор **сильно смещён в IGNORE** (precision over recall) и решает, для владельца ли работа:
в привате — да по умолчанию; в группе — только если владельца @упомянули / реплайнули / это его
зона по `team_context` проекта. Промпт и вся выдача (title/summary/note) — **на русском**.

## Данные / схема

Постгрес-таблицы: `projects`, `people`, `chats`, `project_chats` (M:N), `project_people`,
`messages`, `tasks`, `task_updates`, `task_media`, `settings` (key/value, хранит владельца доски).

Пайплайн статусов задачи (текст, упорядочен): `not_started → in_progress → done → tested →
deployed → reported → prod → prod_verified`. Определён в двух местах — держи их синхронными:
- `worker/src/classifier.ts` → `STATUSES` (ключи, для валидации решения Claude)
- `web/lib/status.ts` → `STATUSES` (ключи + русские лейблы + цвета для доски)

### ⚠️ `db/schema.sql` УСТАРЕЛ (дрейф схемы)

Рабочая БД была доработана вручную (ALTER TABLE), а `schema.sql` не обновляли. Код обращается
к колонкам/таблицам, которых **нет** в `db/schema.sql`:
- таблица `settings (key TEXT PRIMARY KEY, value TEXT)` — исп. в `worker/src/owner.ts`
- `messages.reply_to_text`, `messages.reply_to_sender` — исп. в `ingest.ts` / `processor.ts`
- `tasks.has_unseen BOOLEAN` — исп. в `processor.ts`, `web/app/actions.ts`, `web/app/page.tsx`
- `projects.description`, `projects.team_context TEXT`, `projects.repo_path TEXT` — исп. в `processor.ts` / `classifier.ts`
- таблица `task_messages (task_id, message_id)` — линк задача↔сообщения, исп. в `processor.ts` (`linkTaskMessages`)

Источник истины по схеме — **живая БД `tg_taskboard`**, а не `schema.sql`. Перед работой со
схемой сверяйся с `\d <table>` в psql. При добавлении колонки — примени ALTER к БД **и** обнови
`db/schema.sql`, чтобы дрейф не рос.

## Конфигурация

Секреты — в `.env` каждого пакета (в `.gitignore`). Образец: `worker/.env.example`.
- `worker/.env`: `TG_API_ID`, `TG_API_HASH`, `TG_SESSION` (из `yarn tg-login`), `DATABASE_URL`,
  `MEDIA_DIR` (деф. `../media`), `CLAUDE_BIN`, `CLAUDE_MODEL` (пусто = дефолт подписки),
  `WHISPER_CMD` (пусто = без транскрипции), `POLL_INTERVAL_MS`.
- `web/.env`: `DATABASE_URL`, `MEDIA_DIR`.

### Whisper (транскрибация войсов/видео) — подключён

`media.ts`: при ingest каждое видео/войс → ffmpeg извлекает 16k-mono wav → запускается `WHISPER_CMD`
(через `bash -lc`) → читается `<base>.txt` рядом → кладётся в `media[*].transcript`. Классификатор
получает транскрипт в промпте. Рабочая конфигурация (`worker/.env`, mlx_whisper на Apple Silicon):
```
WHISPER_CMD=/Users/dmitriy/.local/bin/mlx_whisper $AUDIO --model mlx-community/whisper-large-v3-turbo --language ru --output-format txt --output-dir $OUTDIR --verbose False
```
- `$AUDIO`/`$OUTDIR` подставляются уже в кавычках — писать их в команде БЕЗ кавычек.
- Абсолютный путь к `mlx_whisper` обязателен: worker гоняет команду в `bash -lc`, где `~/.local/bin`
  может быть не в PATH. Сам worker при запуске тоже поднимай с `PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"`
  (нужен и `ffmpeg` из homebrew, он вызывается через `execFile`, а не через шелл).
- Модель дефолтно `whisper-tiny` (слабая) — поэтому явно указана `large-v3-turbo`, кэш в `~/.cache/huggingface`.
- Транскрипт пишется на этапе ingest, НЕ при переобработке. Для уже скачанного медиа —
  `yarn backfill-transcripts` (заполняет `messages.media` + `task_media`), с `--reprocess` ещё и
  ставит `processed=false` ТОЛЬКО игнорнутым сообщениям (не привязанным к задаче) — безопасно от дублей.
- Видео-стикеры (webm без аудиодорожки, приходят как `.mp4`) на ffmpeg падают — это норм,
  `transcribe()` ловит и возвращает "".

## Соглашения / на что смотреть

- **ESM везде.** worker — `"type":"module"`, импорты внутри `worker/src` пишутся с расширением
  `.js` (`./db.js`), хотя файлы `.ts` — это требование ESM+tsx. Соблюдай при добавлении файлов.
- **bigint из node-pg приходит строкой.** `chat_id`, `sender_tg_id`, telegram-id и т.п. — строки;
  сравнивай/эхай как строки, парси в число только где реально нужна арифметика (см. `db.ts`).
- **Идемпотентность ingest** держится на `UNIQUE(chat_id, tg_message_id)` + `ON CONFLICT DO NOTHING`.
- **Медиа-роут** `web/app/media/[file]/route.ts` защищён от path traversal через `path.basename`;
  не ослабляй это. Файлы адресуются по `<messages.id>.<ext>`.
- **Claude вызывается как подпроцесс** (`spawn`), а не через API. Ответ парсится из
  `{ result: "..." }` (обёртка `--output-format json`), потом из текста выдёргивается первый
  `{...}` (`extractJson`). При правке промпта держи формат ответа = один JSON-объект без прозы.
- **web/lib/db.ts** кэширует пул в `globalThis` (dev-hot-reload), worker использует свой `pool`.
- Дашборд без авторизации и рассчитан на localhost — не добавляй наружу-смотрящих фич без явной
  просьбы.

## Разовая настройка (кратко)

`createdb tg_taskboard && psql tg_taskboard -f db/schema.sql` (учти дрейф выше) → `claude login`
→ ключи Telegram с my.telegram.org в `worker/.env` → `yarn tg-login` → `yarn dialogs`. Подробности
и опциональный whisper — в [README.md](README.md).
