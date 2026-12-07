import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const ts = fs.readFileSync(path.join(dir, "index.ts"), "utf8");
const shimPath = path.join(dir, ".test-entry.ts");
fs.writeFileSync(
  shimPath,
  `globalThis.Bun = { env: { PORT: "3999" }, serve(opts: any) { (globalThis as any).__serveOpts = opts; return { stop() {} }; } };\n` + ts,
);

try {
  await import(`file:///${shimPath.replace(/\\/g, "/")}`);
  const serve = globalThis.__serveOpts;

  const health = await (await serve.fetch(new Request("http://x/health"))).json();
  if (health.ok !== true || health.apiKeyRequired !== false || health.gpuConnected !== false) {
    throw new Error("health: " + JSON.stringify(health));
  }

  const gpuStatus = await (await serve.fetch(new Request("http://x/api/gpu-status"))).json();
  if (gpuStatus.connected !== false || gpuStatus.clients !== 0) {
    throw new Error("gpu-status: " + JSON.stringify(gpuStatus));
  }

  const cases = [
    [
      "ubah seluruh badan jadi wanita rambut panjang pirang gaun merah",
      (c) =>
        c.clipPrompt.includes("long wavy blonde hair") &&
        c.clipPrompt.includes("wearing elegant red evening dress") &&
        c.negativePrompt.includes("male") &&
        c.negativePrompt.includes("shirtless") &&
        c.preserveBg === true &&
        c.reset === false,
    ],
    [
      "ubah seluruh badan jadi wanita indonesia rambut panjang hitam kaos putih",
      (c) =>
        c.clipPrompt.includes("Indonesian woman") &&
        c.clipPrompt.includes("long sleek black hair") &&
        c.clipPrompt.includes("white crew-neck cotton t-shirt") &&
        !c.clipPrompt.includes("transform") &&
        c.preserveBg === true &&
        c.negativePrompt.includes("shirtless"),
    ],
    [
      "ubah seluruh badan jadi robot cyberpunk di kota neon",
      (c) =>
        c.style === "cyberpunk" &&
        c.background === "neon_city" &&
        c.preserveBg === false &&
        c.accessory === "visor" &&
        c.clipPrompt.includes("cyborg robot"),
    ],
    [
      "ubah seluruh badan jadi robot cyberpunk latar tetap asli",
      (c) => c.style === "cyberpunk" && c.preserveBg === true,
    ],
    [
      "gaya anime blush background pantai senja",
      (c) => c.style === "anime" && c.accessory === "blush" && c.background === "beach" && c.preserveBg === false,
    ],
    [
      "reset",
      (c) => c.reset === true && c.summary.includes("Reset"),
    ],
  ];

  for (const [prompt, pred] of cases) {
    const res = await serve.fetch(
      new Request("http://x/api/parse-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      }),
    );
    const cfg = await res.json();
    if (!pred(cfg)) throw new Error(`prompt "${prompt}": ${JSON.stringify(cfg)}`);
  }

  const workerPy = await (
    await serve.fetch(
      new Request("http://example.com/api/cloud-gpu-worker.py", {
        headers: { host: "example.com", "x-forwarded-proto": "https" },
      }),
    )
  ).text();
  if (!workerPy.includes('WS_SCHEME = "wss"') || !workerPy.includes("stream.encode_image") || !workerPy.includes("preserve_bg") || !workerPy.includes("bg_mode")) {
    throw new Error("cloud-gpu-worker.py invalid");
  }
  const workerTmp = path.join(dir, ".worker-check.py");
  fs.writeFileSync(workerTmp, workerPy);
  const pyCheck = spawnSync("python", ["-m", "py_compile", workerTmp], { encoding: "utf8" });
  fs.unlinkSync(workerTmp);
  if (pyCheck.status !== 0) {
    throw new Error("worker python syntax error: " + (pyCheck.stderr || pyCheck.stdout));
  }

  const ipynbText = await (
    await serve.fetch(
      new Request("http://example.com/api/colab.ipynb", {
        headers: { host: "example.com", "x-forwarded-proto": "https" },
      }),
    )
  ).text();
  const nb = JSON.parse(ipynbText);
  if (nb.metadata?.colab?.gpuType !== "T4" || !JSON.stringify(nb.cells).includes("cloud-gpu-worker.py")) {
    throw new Error("colab.ipynb invalid");
  }

  const html = await (await serve.fetch(new Request("http://x/"))).text();
  const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  if (!m || !html.includes('id="sel-bg"') || !m[1].includes("connectRelayWS") || !m[1].includes("connectLocalDirectWS") || !m[1].includes("drawFitCrop") || !m[1].includes("sendBgMode")) {
    throw new Error("client script missing");
  }
  const clientPath = path.join(dir, ".client-check.mjs");
  fs.writeFileSync(clientPath, m[1]);
  execFileSync(process.execPath, ["--check", clientPath], { stdio: "inherit" });
  fs.unlinkSync(clientPath);

  console.log("ALL TESTS PASS");
} finally {
  fs.rmSync(shimPath, { force: true });
}
