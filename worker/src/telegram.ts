import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { config } from "./config.js";

export function makeClient(session = config.tg.session): TelegramClient {
  return new TelegramClient(
    new StringSession(session),
    config.tg.apiId,
    config.tg.apiHash,
    { connectionRetries: 5, autoReconnect: true },
  );
}
