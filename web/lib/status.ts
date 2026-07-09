export const STATUSES = [
  { key: "not_started", label: "Не начато", color: "#64748b" },
  { key: "in_progress", label: "В процессе", color: "#3b82f6" },
  { key: "done", label: "Сделано", color: "#8b5cf6" },
  { key: "tested", label: "Протестировано", color: "#06b6d4" },
  { key: "deployed", label: "На деве", color: "#0ea5e9" },
  { key: "prod", label: "Запродил", color: "#22c55e" },
  { key: "prod_verified", label: "Прод проверен", color: "#16a34a" },
] as const;

export type StatusKey = (typeof STATUSES)[number]["key"];

export const statusMeta = (key: string) =>
  STATUSES.find((s) => s.key === key) ?? STATUSES[0];
