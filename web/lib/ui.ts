import type { CSSProperties } from "react";

export const ACCENT = "#6366f1";

// Deep link that opens a specific message in Telegram Desktop.
// - user (positive id)      → tg://openmessage (opens the DM)
// - supergroup/channel (-100…) → https://t.me/c/<id>/<msg> (jumps to the message)
// - basic group (other neg) → tg://openmessage?chat_id (opens the chat)
export function tgLink(chatId: string, msgId: number): string {
  const id = String(chatId);
  if (!id.startsWith("-")) return `tg://openmessage?user_id=${id}&message_id=${msgId}`;
  if (id.startsWith("-100")) return `https://t.me/c/${id.slice(4)}/${msgId}`;
  return `tg://openmessage?chat_id=${id.slice(1)}&message_id=${msgId}`;
}

export function hexA(hex: string, a: number): string {
  const h = hex.replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

export function initials(name: string | null): string {
  if (!name) return "?";
  const p = name.trim().split(/\s+/);
  return (p[0][0] + (p[1] ? p[1][0] : "")).toUpperCase();
}

export function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 42% 52%)`;
}

export function plural(n: number): string {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return "е";
  if (d >= 2 && d <= 4 && (dd < 10 || dd >= 20)) return "я";
  return "й";
}

export function tagStyle(color: string): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    border: `1px solid ${hexA(color, 0.5)}`,
    color,
    background: hexA(color, 0.08),
    borderRadius: 6,
    padding: "2px 8px",
    fontSize: 11,
    fontWeight: 500,
    whiteSpace: "nowrap",
  };
}

export function avatarStyle(name: string, size = 20): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: size,
    height: size,
    borderRadius: 999,
    background: avatarColor(name),
    color: "#fff",
    fontSize: size <= 18 ? 9 : 9.5,
    fontWeight: 700,
    letterSpacing: "0.02em",
    flexShrink: 0,
  };
}
