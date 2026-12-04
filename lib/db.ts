import { neon } from "@neondatabase/serverless";
import { requireEnv } from "./config";

let _sql: ReturnType<typeof neon> | null = null;

function client() {
  if (!_sql) _sql = neon(requireEnv("DATABASE_URL"));
  return _sql;
}

/** Run a parameterised query ($1, $2 …) and return rows. */
export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const rows = await client().query(text, params);
  return rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
