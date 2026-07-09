export type TaskMedia = { type: string; path: string; transcript: string | null };
export type TaskUpdate = { note: string; at: string };
export type SourceMessage = {
  tg_message_id: number;
  chat_id: string;
  sender: string;
  text: string;
  at: string;
  media: TaskMedia[];
};

export type Task = {
  id: number;
  project_id: number;
  title: string;
  summary: string | null;
  status: string;
  has_unseen: boolean;
  reported_dev: boolean;
  reported_prod: boolean;
  project_name: string;
  color: string;
  from_name: string | null;
  from_avatar: string | null;
  media: TaskMedia[];
  updates: TaskUpdate[];
  source_messages: SourceMessage[];
};

export type Project = { id: number; name: string; color: string };
