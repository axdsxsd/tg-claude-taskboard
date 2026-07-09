# TG Taskboard

Читает указанные Telegram-чаты твоим аккаунтом, прогоняет новые сообщения через
Claude (на твоей Max-подписке, без API-биллинга) и раскладывает задачи по проектам
на локальной канбан-доске. Скрины и видео из чата подтягиваются к задаче; из видео/войсов
берётся текст (опционально, через whisper).

```
worker/   — GramJS-слушатель + классификатор (claude -p) + скачивание медиа
web/      — Next.js дашборд (канбан по проектам)
db/       — schema.sql
media/    — скачанные файлы (расшарены между worker и web)
```

## Разовая настройка

1. **Postgres** (уже локальный, база `tg_taskboard` создана). Если надо пересоздать:
   ```bash
   createdb tg_taskboard
   psql tg_taskboard -f db/schema.sql
   ```

2. **Claude CLI** — залогинься своим Max-аккаунтом (один раз):
   ```bash
   claude login
   ```

3. **Telegram API-ключи** — зайди на https://my.telegram.org → *API development tools*,
   создай приложение, скопируй `api_id` и `api_hash` в `worker/.env` (`TG_API_ID`, `TG_API_HASH`).

4. **Логин в Telegram** (создаёт сессию, спросит телефон/код):
   ```bash
   cd worker && yarn tg-login
   ```
   Вставь напечатанную строку в `worker/.env` → `TG_SESSION`.
   (Скрипт называется `tg-login`, а не `login`, потому что `yarn login` — встроенная команда yarn для npm.)

5. **Синхронизируй список чатов** (чтобы выбирать их в дашборде):
   ```bash
   cd worker && yarn dialogs
   ```

## Запуск

```bash
# терминал 1 — слушатель + классификатор
cd worker && yarn dev

# терминал 2 — дашборд
cd web && yarn dev     # http://localhost:4321
```

В дашборде → **Настройки**: создай проекты и привяжи к ним чаты (у одного чата может
быть несколько проектов). Дальше воркер сам ловит новые сообщения, а Claude решает —
новая задача, апдейт существующей или мусор.

## Видео → текст (опционально)

Поставь whisper и пропиши команду в `worker/.env` → `WHISPER_CMD`, например:
```
WHISPER_CMD=whisper "$AUDIO" --model small --language ru --output_format txt --output_dir "$OUTDIR"
```
Без неё видео/войсы всё равно сохраняются и показываются, просто без расшифровки.
```
