import pg from "pg";
import { config } from "./config.js";

// bigint columns come back as strings from node-pg by default; keep them as
// strings for ids we only compare/echo, but parse numeric where we do math.
export const pool = new pg.Pool({ connectionString: config.databaseUrl });

export async function q<T extends pg.QueryResultRow = any>(
  text: string,
  params: any[] = [],
): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export async function one<T extends pg.QueryResultRow = any>(
  text: string,
  params: any[] = [],
): Promise<T | undefined> {
  const rows = await q<T>(text, params);
  return rows[0];
}
