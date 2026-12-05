import { getDb, isMissingDb, json, preflight, publicPost } from "./_lib.mjs";

export const handler = async (event) => {
  const pf = preflight(event);
  if (pf) return pf;
  if (event.httpMethod !== "GET") {
    return json(405, { error: "method not allowed" });
  }
  const id =
    (event.queryStringParameters && event.queryStringParameters.id) || "";
  if (!/^[a-z0-9]{6}$/.test(id)) {
    return json(404, { error: "board not found" });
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
      SELECT id, name FROM boards WHERE id = ${id}
    `;
    if (!boards.length) return json(404, { error: "board not found" });
    const posts = await db.sql`
      SELECT id, board_id, name, yesterday, today, blockers, day, created_at
      FROM posts WHERE board_id = ${id}
      ORDER BY day DESC, created_at ASC
      LIMIT 200
    `;
    return json(200, {
      id: boards[0].id,
      name: boards[0].name,
      posts: posts.map(publicPost),
    });
  } catch (err) {
    if (isMissingDb(err)) {
      return json(503, { error: "database is not configured yet" });
    }
    return json(500, { error: "internal error" });
  }
};
