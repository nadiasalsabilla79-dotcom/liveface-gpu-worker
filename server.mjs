import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tsPath = path.join(__dirname, "index.ts");
const tsSrc = fs.readFileSync(tsPath, "utf8");

// Load parsePrompt & Bun.serve handler from index.ts using Node 24 native TS execution
const shimPath = path.join(__dirname, ".node-entry.ts");
const shim =
  `globalThis.Bun = { env: process.env, serve(opts: any) { (globalThis as any).__livefaceServe = opts; return { stop() {} }; } };\n` +
  tsSrc;
fs.writeFileSync(shimPath, shim);
await import(`file:///${shimPath.replace(/\\/g, "/")}`);
fs.unlinkSync(shimPath);

const handler = globalThis.__livefaceServe.fetch;
const port = Number(process.env.PORT ?? 3000);

const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 && req.method !== "GET" && req.method !== "HEAD" ? Buffer.concat(chunks) : undefined;
    const url = `http://${req.headers.host || "localhost"}${req.url || "/"}`;
    const webReq = new Request(url, {
      method: req.method,
      headers: req.headers,
      body,
    });
    const webRes = await handler(webReq);
    res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
    const ab = await webRes.arrayBuffer();
    res.end(Buffer.from(ab));
  } catch (err) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[LiveFace Studio] Node server listening on http://localhost:${port} (0 API Key)`);
});
