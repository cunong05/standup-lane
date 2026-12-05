import {
  getDb,
  isMissingDb,
  json,
  parseBody,
  preflight,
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
  const postId = Number(data.postId);
  const name = typeof data.name === "string" ? data.name.trim() : "";

  if (!/^[a-z0-9]{6}$/.test(boardId)) {
    return json(404, { error: "board not found" });
  }
  if (!Number.isInteger(postId) || postId < 1) {
    return json(404, { error: "post not found" });
  }
  if (!validText(name, 1, 30)) {
    return json(400, { error: "name must be 1 to 30 characters" });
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
    const rows = await db.sql`
      SELECT id, name FROM posts WHERE id = ${postId} AND board_id = ${boardId}
    `;
    if (!rows.length) return json(404, { error: "post not found" });
    if (rows[0].name !== name) {
      return json(400, { error: "only the author can delete this post" });
    }
    await db.sql`
      DELETE FROM posts WHERE id = ${postId}
    `;
    return json(200, { ok: true, deleted: postId });
  } catch (err) {
    if (isMissingDb(err)) {
      return json(503, { error: "database is not configured yet" });
    }
    return json(500, { error: "internal error" });
  }
};
