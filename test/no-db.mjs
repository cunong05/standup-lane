// Verifies the missing-database path with the REAL getDatabase() call:
// with no NETLIFY_DB_URL set, handlers must return a clear 503, not a crash.
import { handler as createBoard } from "../netlify/functions/create-board.mjs";
import { handler as getBoard } from "../netlify/functions/get-board.mjs";

if (process.env.NETLIFY_DB_URL) {
  console.log("SKIP: NETLIFY_DB_URL is set in this environment");
  process.exit(0);
}

const created = await createBoard({
  httpMethod: "POST",
  headers: {},
  body: JSON.stringify({ name: "Test Team" }),
  queryStringParameters: {},
});
console.log("create-board without DB:", created.statusCode, created.body);

const board = await getBoard({
  httpMethod: "GET",
  headers: {},
  body: undefined,
  queryStringParameters: { id: "abc123" },
});
console.log("get-board without DB:", board.statusCode, board.body);

const ok =
  created.statusCode === 503 &&
  JSON.parse(created.body).error === "database is not configured yet" &&
  board.statusCode === 503;
console.log(ok ? "503 PATH OK" : "503 PATH FAILED");
process.exit(ok ? 0 : 1);
