import WebSocket from "ws";

const RELAY_URL = process.env.RELAY_URL;
const RELAY_SECRET = process.env.RELAY_SECRET;
const LOCAL_ORIGIN = (process.env.LOCAL_ORIGIN || "http://127.0.0.1:3001").replace(/\/$/, "");

if (!RELAY_URL || !RELAY_SECRET) {
  console.error("Missing RELAY_URL or RELAY_SECRET");
  process.exit(1);
}

const HTTP_PING_URL = RELAY_URL.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/tunnel$/, "/relay-ping");

let ws = null;
let pingTimer = null;

function connect() {
  ws = new WebSocket(RELAY_URL, { headers: { "x-relay-secret": RELAY_SECRET } });

  ws.on("open", () => {
    console.log("[client] connected to", RELAY_URL);
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (ws && ws.readyState === 1) ws.ping();
    }, 20_000);
  });

  ws.on("message", async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString("utf8")); } catch { return; }
    if (msg.type !== "req") return;

    try {
      const headers = { ...(msg.headers || {}) };
      const init = { method: msg.method || "GET", headers };
      if (msg.bodyBase64 && msg.method !== "GET" && msg.method !== "HEAD") {
        init.body = Buffer.from(msg.bodyBase64, "base64");
      }
      const res = await fetch(LOCAL_ORIGIN + msg.url, init);
      const buf = Buffer.from(await res.arrayBuffer());
      const outHeaders = {};
      res.headers.forEach((v, k) => {
        const kl = k.toLowerCase();
        if (kl === "transfer-encoding" || kl === "connection" || kl === "content-encoding" || kl === "keep-alive") return;
        outHeaders[kl] = v;
      });
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({
          type: "res",
          id: msg.id,
          status: res.status,
          headers: outHeaders,
          bodyBase64: buf.toString("base64")
        }));
      }
    } catch (e) {
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({
          type: "res",
          id: msg.id,
          status: 502,
          headers: { "content-type": "application/json" },
          bodyBase64: Buffer.from(JSON.stringify({ error: "LOCAL_UPSTREAM_ERROR", message: String(e) })).toString("base64")
        }));
      }
    }
  });

  ws.on("close", (code) => {
    clearInterval(pingTimer);
    console.log("[client] closed (" + code + "), reconnecting in 2s...");
    setTimeout(connect, 2000);
  });

  ws.on("error", (err) => {
    console.error("[client] ws error:", err.message);
  });
}

// Keep Render free tier warm
setInterval(() => {
  fetch(HTTP_PING_URL).catch(() => {});
}, 4 * 60 * 1000);

connect();
