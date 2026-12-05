// Applies the migration SQL files to a database given by connection string.
// Usage: node test/apply-migrations.mjs <connectionString>
import { readFileSync } from "node:fs";
import { getDatabase } from "@netlify/database";

const conn = process.argv[2];
if (!conn) { console.error("usage: apply-migrations.mjs <connectionString>"); process.exit(2); }
const db = getDatabase({ connectionString: conn });
for (const file of [
  "netlify/database/migrations/20261205230000_create_boards.sql",
  "netlify/database/migrations/20261205230001_create_posts.sql",
]) {
  const sql = readFileSync(file, "utf8");
  const statements = sql.split(";").map((s) => s.trim()).filter(Boolean);
  for (const stmt of statements) {
    // Call the sql tag function directly with a synthetic template strings array.
    await db.sql(Object.assign([stmt], { raw: [stmt] }));
  }
  console.log("applied", file);
}
const tables = await db.sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`;
console.log("tables now:", JSON.stringify(tables.map((t) => t.table_name)));
