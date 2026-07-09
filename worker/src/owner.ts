import type { TelegramClient } from "telegram";
import { q } from "./db.js";

export type Owner = { id: string | null; username: string | null; name: string | null };

async function setSetting(key: string, value: string | null) {
  await q(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
}

// Fetch the logged-in account (the board owner) and persist it.
export async function syncOwner(client: TelegramClient): Promise<Owner> {
  const me: any = await client.getMe();
  const owner: Owner = {
    id: me?.id?.toString() ?? null,
    username: me?.username ?? null,
    name: [me?.firstName, me?.lastName].filter(Boolean).join(" ") || me?.username || null,
  };
  await setSetting("owner_id", owner.id);
  await setSetting("owner_username", owner.username);
  await setSetting("owner_name", owner.name);
  return owner;
}

export async function loadOwner(): Promise<Owner> {
  const rows = await q<{ key: string; value: string }>(
    `SELECT key, value FROM settings WHERE key IN ('owner_id','owner_username','owner_name')`,
  );
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { id: m.owner_id ?? null, username: m.owner_username ?? null, name: m.owner_name ?? null };
}
