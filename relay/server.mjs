import http from "node:http";
import crypto from "node:crypto";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 10000);
const SECRET = process.env.RELAY_SECRET || "";

let tunnelWs = null;
const pending = new Map();

const server = http.createServer((req, res) => {
  // CORS headers for direct or proxied browser calls
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type, authorization");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/relay-ping") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, connected: Boolean(tunnelWs && tunnelWs.readyState === 1), pending: pending.size }));
    return;
  }

  if (!tunnelWs || tunnelWs.readyState !== 1) {
    res.writeHead(503, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "TUNNEL_OFFLINE", message: "Live Fiber backend tunnel is reconnecting; retry shortly." }));
    return;
  }

  const chunks = [];
  let total = 0;
  req.on("data", (c) => {
    total += c.length;
    if (total <= 2 * 1024 * 1024) chunks.push(c);
  });
  req.on("end", () => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(id);
      if (!res.headersSent) {
        res.writeHead(504, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "TUNNEL_TIMEOUT", message: "Upstream Fiber backend timed out." }));
      }
    }, 90_000);

    pending.set(id, { res, timer });

    const fwdHeaders = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const kl = k.toLowerCase();
      if (kl === "host" || kl === "connection" || kl === "content-length" || kl === "accept-encoding") continue;
      if (typeof v === "string") fwdHeaders[kl] = v;
    }

    try {
      tunnelWs.send(JSON.stringify({
        type: "req",
        id,
        method: req.method || "GET",
        url: req.url || "/",
        headers: fwdHeaders,
        bodyBase64: chunks.length ? Buffer.concat(chunks).toString("base64") : ""
      }));
    } catch (e) {
      clearTimeout(timer);
      pending.delete(id);
      if (!res.headersSent) {
        res.writeHead(502, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "TUNNEL_SEND_FAILED", message: String(e) }));
      }
    }
  });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

server.on("upgrade", (req, socket, head) => {
  if (req.url !== "/tunnel") {
    socket.destroy();
    return;
  }
  if (!SECRET || req.headers["x-relay-secret"] !== SECRET) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (tunnelWs && tunnelWs !== ws) {
      try { tunnelWs.terminate(); } catch {}
    }
    tunnelWs = ws;
    console.log("[relay] tunnel connected");

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString("utf8"));
        if (msg.type === "res" && msg.id && pending.has(msg.id)) {
          const entry = pending.get(msg.id);
          pending.delete(msg.id);
          clearTimeout(entry.timer);
          const headers = { ...(msg.headers || {}) };
          headers["access-control-allow-origin"] = "*";
          const body = msg.bodyBase64 ? Buffer.from(msg.bodyBase64, "base64") : Buffer.alloc(0);
          entry.res.writeHead(msg.status || 200, headers);
          entry.res.end(body);
        }
      } catch (e) {
        console.error("[relay] bad message:", e);
      }
    });

    ws.on("close", () => {
      if (tunnelWs === ws) tunnelWs = null;
      console.log("[relay] tunnel disconnected");
    });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("[relay] listening on :" + PORT);
});
