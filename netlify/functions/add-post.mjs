import {
  dbCode,
  getDb,
  isMissingDb,
  json,
  parseBody,
  preflight,
  publicPost,
  todayUtc,
  validText,
} from "./_lib.mjs";

export const handler = async (event) => {
  const pf = preflight(event);
  if (pf) return pf;
  if (event.httpMethod !== "POST") {
    return json(405, { error: "method not allowed" });
  }
  const parsed = parseBody(event);
  if (!parsed.ok) return json(400, { error: "invalid JSON" });

  const data = parsed.data;
  const boardId = typeof data.boardId === "string" ? data.boardId.trim() : "";
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const yesterday =
    typeof data.yesterday === "string" ? data.yesterday.trim() : "";
  const today = typeof data.today === "string" ? data.today.trim() : "";
  const blockers =
    typeof data.blockers === "string" ? data.blockers.trim() : "";

  if (!/^[a-z0-9]{6}$/.test(boardId)) {
    return json(404, { error: "board not found" });
  }
  if (!validText(name, 1, 30)) {
    return json(400, { error: "name must be 1 to 30 characters" });
  }
  if (!validText(yesterday, 1, 280)) {
    return json(400, { error: "yesterday must be 1 to 280 characters" });
  }
  if (!validText(today, 1, 280)) {
    return json(400, { error: "today must be 1 to 280 characters" });
  }
  if (blockers.length > 280) {
    return json(400, { error: "blockers must be at most 280 characters" });
  }

  let db;
  try {
    db = getDb();
  } catch (err) {
    if (isMissingDb(err)) {
      return json(503, { error: "database is not configured yet" });
    }
    return json(500, { error: "internal error" });
  }

  try {
    const boards = await db.sql`
      SELECT id FROM boards WHERE id = ${boardId}
    `;
    if (!boards.length) return json(404, { error: "board not found" });

    const day = todayUtc();
    const rows = await db.sql`
      INSERT INTO posts (board_id, name, yesterday, today, blockers, day)
      VALUES (${boardId}, ${name}, ${yesterday}, ${today}, ${blockers}, ${day})
      RETURNING id, board_id, name, yesterday, today, blockers, day, created_at
    `;
    return json(201, publicPost(rows[0]));
  } catch (err) {
    if (dbCode(err) === "23505") {
      return json(400, { error: "you already posted today" });
    }
    if (dbCode(err) === "23503") {
      return json(404, { error: "board not found" });
    }
    if (isMissingDb(err)) {
      return json(503, { error: "database is not configured yet" });
    }
    return json(500, { error: "internal error" });
  }
};
