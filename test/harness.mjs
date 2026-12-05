// Harness: runs the real Netlify Function handlers against an in-memory fake
// that implements the same db.sql tagged-template interface as @netlify/database.
// No real Postgres is available locally, so this exercises all handler logic:
// validation, the one-post-per-day rule, author-only delete, and ordering.

import { setDbOverride } from "../netlify/functions/_lib.mjs";
import { handler as createBoard } from "../netlify/functions/create-board.mjs";
import { handler as getBoard } from "../netlify/functions/get-board.mjs";
import { handler as addPost } from "../netlify/functions/add-post.mjs";
import { handler as deletePost } from "../netlify/functions/delete-post.mjs";

function makeFakeDb() {
  const boards = new Map();
  const posts = new Map();
  let nextId = 1;

  const db = {
    boards,
    posts,
    async sql(strings, ...values) {
      const query = strings
        .reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ""), "")
        .replace(/\s+/g, " ")
        .trim();
      if (query.startsWith("INSERT INTO boards")) {
        const [id, name] = values;
        if (boards.has(id)) {
          const err = new Error("Failed query: INSERT INTO boards");
          err.cause = { code: "23505" };
          throw err;
        }
        boards.set(id, { id, name, created_at: new Date().toISOString() });
        return [{ id, name }];
      }
      if (query.startsWith("SELECT id, name FROM boards WHERE id")) {
        const board = boards.get(values[0]);
        return board ? [{ id: board.id, name: board.name }] : [];
      }
      if (query.startsWith("SELECT id FROM boards WHERE id")) {
        return boards.has(values[0]) ? [{ id: values[0] }] : [];
      }
      if (query.startsWith("SELECT id, board_id, name, yesterday, today, blockers, day, created_at FROM posts WHERE board_id")) {
        const rows = [...posts.values()]
          .filter((p) => p.board_id === values[0])
          .sort((a, b) =>
            a.day === b.day
              ? a.created_at.localeCompare(b.created_at)
              : b.day.localeCompare(a.day)
          )
          .slice(0, 200);
        return rows;
      }
      if (query.startsWith("INSERT INTO posts")) {
        const [boardId, name, yesterday, today, blockers, day] = values;
        if (!boards.has(boardId)) {
          const err = new Error("Failed query: INSERT INTO posts");
          err.cause = { code: "23503" };
          throw err;
        }
        for (const p of posts.values()) {
          if (p.board_id === boardId && p.name === name && p.day === day) {
            const err = new Error("Failed query: INSERT INTO posts");
            err.cause = { code: "23505" };
            throw err;
          }
        }
        const row = {
          id: nextId++,
          board_id: boardId,
          name,
          yesterday,
          today,
          blockers,
          day,
          created_at: new Date().toISOString(),
        };
        posts.set(row.id, row);
        return [row];
      }
      if (query.startsWith("SELECT id, name FROM posts WHERE id")) {
        const [postId, boardId] = values;
        const post = posts.get(postId);
        if (!post || post.board_id !== boardId) return [];
        return [{ id: post.id, name: post.name }];
      }
      if (query.startsWith("DELETE FROM posts WHERE id")) {
        posts.delete(values[0]);
        return [];
      }
      throw new Error("fake db: unhandled query: " + query);
    },
    seedPost(row) {
      const full = {
        id: nextId++,
        created_at: new Date().toISOString(),
        ...row,
      };
      posts.set(full.id, full);
      return full;
    },
  };
  return db;
}

const fake = makeFakeDb();
setDbOverride(fake);

let passed = 0;
let failed = 0;
function check(label, cond, extra) {
  if (cond) {
    passed++;
    console.log("PASS " + label);
  } else {
    failed++;
    console.log("FAIL " + label + (extra ? " :: " + extra : ""));
  }
}

function event(method, body, query) {
  return {
    httpMethod: method,
    headers: {},
    body: body === undefined ? undefined : JSON.stringify(body),
    queryStringParameters: query || {},
  };
}

async function call(handler, ev) {
  const res = await handler(ev);
  let parsed = null;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    parsed = null;
  }
  return { status: res.statusCode, body: parsed, headers: res.headers };
}

// 1. create board, valid
const created = await call(createBoard, event("POST", { name: "Rocket Team" }));
check("create-board returns 201", created.status === 201, JSON.stringify(created));
check("board id is 6 lowercase alphanumerics", /^[a-z0-9]{6}$/.test(created.body.id));
check("shareUrl contains board id", created.body.shareUrl.includes(created.body.id));
const boardId = created.body.id;

// 2. create board, invalid name
const badName = await call(createBoard, event("POST", { name: "" }));
check("create-board empty name returns 400", badName.status === 400);

// 3. create board, bad JSON
const badJson = await createBoard({ httpMethod: "POST", headers: {}, body: "{not json", queryStringParameters: {} });
check("create-board bad JSON returns 400", badJson.statusCode === 400);

// 4. get board, unknown code
const unknown = await call(getBoard, event("GET", undefined, { id: "zzzzzz" }));
check("get-board unknown returns 404", unknown.status === 404);

// 5. get board, fresh board has no posts
const fresh = await call(getBoard, event("GET", undefined, { id: boardId }));
check("get-board returns 200 with empty posts", fresh.status === 200 && Array.isArray(fresh.body.posts) && fresh.body.posts.length === 0);

// 6. add post, valid
const post1 = await call(addPost, event("POST", {
  boardId, name: "Ana", yesterday: "Shipped the login fix", today: "Start the billing page", blockers: "",
}));
check("add-post returns 201", post1.status === 201, JSON.stringify(post1));
check("add-post returns the post with today as day", post1.body.day === new Date().toISOString().slice(0, 10));

// 7. add post, same name same day must fail
const dup = await call(addPost, event("POST", {
  boardId, name: "Ana", yesterday: "Other work", today: "More work", blockers: "",
}));
check("duplicate post same name/day returns 400", dup.status === 400, JSON.stringify(dup));
check("duplicate error message", dup.body.error === "you already posted today");

// 8. add post, different name same day is fine
const post2 = await call(addPost, event("POST", {
  boardId, name: "Ben", yesterday: "Reviewed PRs", today: "Write tests", blockers: "Waiting on API keys",
}));
check("second teammate can post same day", post2.status === 201);

// 9. add post, validation errors
const longYesterday = await call(addPost, event("POST", {
  boardId, name: "Cid", yesterday: "x".repeat(281), today: "Work", blockers: "",
}));
check("yesterday over 280 chars returns 400", longYesterday.status === 400);
const longBlockers = await call(addPost, event("POST", {
  boardId, name: "Cid", yesterday: "Work", today: "Work", blockers: "x".repeat(281),
}));
check("blockers over 280 chars returns 400", longBlockers.status === 400);

// 10. add post, unknown board
const noBoard = await call(addPost, event("POST", {
  boardId: "zzzzzz", name: "Cid", yesterday: "Work", today: "Work",
}));
check("add-post unknown board returns 404", noBoard.status === 404);

// 11. delete post, wrong name must fail
const wrongName = await call(deletePost, event("POST", { boardId, postId: post1.body.id, name: "Ben" }));
check("delete by wrong name returns 400", wrongName.status === 400, JSON.stringify(wrongName));

// 12. delete post, correct name succeeds
const deleted = await call(deletePost, event("POST", { boardId, postId: post1.body.id, name: "Ana" }));
check("delete by author returns 200", deleted.status === 200 && deleted.body.ok === true);

// 13. delete post again, now missing
const gone = await call(deletePost, event("POST", { boardId, postId: post1.body.id, name: "Ana" }));
check("delete of missing post returns 404", gone.status === 404);

// 14. ordering: seed an older-day post, get-board must list newest day first
const yesterdayDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
fake.seedPost({ board_id: boardId, name: "Dee", yesterday: "Old work", today: "Old plan", blockers: "", day: yesterdayDate });
const board = await call(getBoard, event("GET", undefined, { id: boardId }));
const days = board.body.posts.map((p) => p.day);
check("get-board orders newest day first", days.length === 2 && days[0] > days[1], JSON.stringify(days));
check("older seeded post is present", board.body.posts.some((p) => p.name === "Dee"));

// 15. OPTIONS preflight
const preflight = await call(createBoard, { httpMethod: "OPTIONS", headers: {}, body: undefined, queryStringParameters: {} });
check("OPTIONS returns 204 with CORS header", preflight.status === 204 && preflight.headers["Access-Control-Allow-Origin"] === "*");

// 16. wrong method
const wrongMethod = await call(getBoard, event("POST", {}, { id: boardId }));
check("get-board with POST returns 405", wrongMethod.status === 405);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
