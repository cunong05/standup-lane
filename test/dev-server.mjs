// Minimal local stand-in for `netlify dev`: serves public/ statically and invokes
// the real function handlers over HTTP, so the 503 no-database path can be
// verified end to end. Run: node test/dev-server.mjs [port]
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2] || 8903);

const handlers = {};
async function getHandler(name) {
  if (!handlers[name]) {
    const mod = await import(`../netlify/functions/${name}.mjs`);
    handlers[name] = mod.handler;
  }
  return handlers[name];
}

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const fnMatch = url.pathname.match(/^\/(?:api|\.netlify\/functions)\/([a-z-]+)$/);
  if (fnMatch) {
    const name = fnMatch[1];
    const file = path.join(root, "netlify", "functions", `${name}.mjs`);
    if (!existsSync(file)) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "function not found" }));
      return;
    }
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      const handler = await getHandler(name);
      const event = {
        httpMethod: req.method,
        headers: req.headers,
        body: body || undefined,
        queryStringParameters: Object.fromEntries(url.searchParams),
      };
      const result = await handler(event);
      res.writeHead(result.statusCode, result.headers);
      res.end(result.body);
    });
    return;
  }
  let filePath = path.join(root, "public", url.pathname === "/" ? "index.html" : url.pathname);
  if (!filePath.startsWith(path.join(root, "public")) || !existsSync(filePath)) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  const data = await readFile(filePath);
  res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
  res.end(data);
});

server.listen(port, () => console.log(`dev stand-in listening on ${port}`));
