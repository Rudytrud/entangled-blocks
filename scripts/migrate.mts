// Applies db/migrations/*.sql in order. Idempotent (every statement uses IF NOT EXISTS).
//   DATABASE_URL=... npx tsx scripts/migrate.ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const { pool } = await import("../src/lib/db");

const dir = join(process.cwd(), "db", "migrations");
for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  console.log("applying", f);
  await pool().query(readFileSync(join(dir, f), "utf8"));
}
await pool().end();
console.log("done");
