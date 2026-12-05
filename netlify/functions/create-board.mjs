import { dbCode, getDb, isMissingDb, json, newBoardId, parseBody, preflight } from "./_lib.mjs";

export const handler = async (event) => {
  const pf = preflight(event);
  if (pf) return pf;
  if (event.httpMethod !== "POST") {
    return json(405, { error: "method not allowed" });
  }
  const parsed = parseBody(event);
  if (!parsed.ok) return json(400, { error: "invalid JSON" });

  const name =
    typeof parsed.data.name === "string" ? parsed.data.name.trim() : "";
  if (name.length < 1 || name.length > 60) {
    return json(400, { error: "name must be 1 to 60 characters" });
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

  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newBoardId();
    try {
      const rows = await db.sql`
        INSERT INTO boards (id, name) VALUES (${id}, ${name})
        RETURNING id, name
      `;
      const board = rows[0];
      const host = event.headers && event.headers.host;
      const proto =
        (event.headers && event.headers["x-forwarded-proto"]) || "https";
      const shareUrl = host
        ? `${proto}://${host}/?board=${board.id}`
        : `/?board=${board.id}`;
      return json(201, { id: board.id, name: board.name, shareUrl });
    } catch (err) {
      if (dbCode(err) === "23505") continue;
      if (isMissingDb(err)) {
        return json(503, { error: "database is not configured yet" });
      }
      return json(500, { error: "internal error" });
    }
  }
  return json(500, { error: "could not create board, please retry" });
};
