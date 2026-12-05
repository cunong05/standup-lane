import { randomBytes } from "node:crypto";
import { getDatabase } from "@netlify/database";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

export function json(status, body) {
  return { statusCode: status, headers: CORS, body: JSON.stringify(body) };
}

export function preflight(event) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: CORS, body: "" };
  }
  return null;
}

export function parseBody(event) {
  try {
    return { ok: true, data: JSON.parse(event.body || "{}") };
  } catch {
    return { ok: false };
  }
}

// Test hook only. Production leaves this unset, so getDatabase() runs for real.
// The harness sets an in-memory fake here to exercise handler logic locally.
let dbOverride = null;
export function setDbOverride(db) {
  dbOverride = db;
}

export function getDb() {
  if (dbOverride) return dbOverride;
  return getDatabase();
}

export function isMissingDb(err) {
  if (!err) return false;
  if (err.name === "MissingDatabaseConnectionError") return true;
  return /NETLIFY_DB_URL/.test(String(err.message || ""));
}

// @netlify/database wraps driver errors: the Postgres code (23505, 23503)
// lives in err.cause.code, not on the top-level error.
export function dbCode(err) {
  if (!err) return undefined;
  if (err.code) return err.code;
  if (err.cause && err.cause.code) return err.cause.code;
  return undefined;
}

export function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function isoDate(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function isoTs(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function newBoardId() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(6);
  let id = "";
  for (const byte of bytes) id += chars[byte % chars.length];
  return id;
}

export function validText(value, min, max) {
  return (
    typeof value === "string" &&
    value.trim().length >= min &&
    value.trim().length <= max
  );
}

export function publicPost(row) {
  return {
    id: row.id,
    boardId: row.board_id,
    name: row.name,
    yesterday: row.yesterday,
    today: row.today,
    blockers: row.blockers,
    day: isoDate(row.day),
    createdAt: isoTs(row.created_at),
  };
}
