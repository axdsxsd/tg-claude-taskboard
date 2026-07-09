import pg from "pg";

const globalForPg = globalThis as unknown as { _pgPool?: pg.Pool };

export const pool =
  globalForPg._pgPool ?? new pg.Pool({ connectionString: process.env.DATABASE_URL });
if (process.env.NODE_ENV !== "production") globalForPg._pgPool = pool;

export async function q<T extends pg.QueryResultRow = any>(
  text: string,
  params: any[] = [],
): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}
