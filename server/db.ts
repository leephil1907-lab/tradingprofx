import pg from "pg";\nimport type { PoolClient } from "pg";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const { Pool } = pg;
if (!process.env.DATABASE_URL) console.warn("DATABASE_URL is not configured; API database routes will be unavailable.");
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 });
export async function migrate() {
 const sql = await readFile(fileURLToPath(new URL("./db/schema.sql", import.meta.url)), "utf8");
 await pool.query(sql);
}
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
 const client = await pool.connect();
 try { await client.query("BEGIN"); const value = await fn(client); await client.query("COMMIT"); return value; }
 catch (error) { await client.query("ROLLBACK"); throw error; }
 finally { client.release(); }
}
