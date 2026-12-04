import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;

// 本地开发时各路由会被打包成独立模块，用 globalThis 让它们共享同一个内存数据库。
const g = globalThis as unknown as { __pglite?: Promise<PGlite> | undefined };

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
  g.__pglite ??= startLocal().catch((error: unknown) => {
    g.__pglite = undefined;
    throw error;
  });
  return (await (await g.__pglite).query<T>(text, params)).rows;
}

// 冷启动时让数据库连接与身份校验并行建立，而不是排在其后。
export function warmDb(): void {
  sql("select 1").catch(() => undefined);
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
