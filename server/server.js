
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const helmet = require("helmet");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(helmet());
app.use(express.json({ limit: "10kb" }));

const devices = new Map();

const adminToken = crypto.randomBytes(32).toString("hex");
let pairingCode = String(crypto.randomInt(100000, 1000000));

function adminOnly(req, res, next) {
  const auth = req.headers.authorization || "";
  const supplied = auth.startsWith("Bearer ")
    ? auth.slice(7)
    : "";

  if (
    !supplied ||
    supplied.length !== adminToken.length ||
    !crypto.timingSafeEqual(
      Buffer.from(supplied),
      Buffer.from(adminToken)
    )
  ) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  next();
}

app.get("/", (req, res) => {
  res.json({
    name: "THE WOLF Ω",
    status: "ONLINE",
    version: "1.0.0"
  });
});

app.get("/api/status", adminOnly, (req, res) => {
  res.json({
    server: "ONLINE",
    connectedDevices: [...devices.values()]
      .filter(d => d.online).length,
    pairedDevices: devices.size
  });
});

app.get("/api/devices", adminOnly, (req, res) => {
  res.json({
    devices: [...devices.values()].map(d => ({
      id: d.id,
      name: d.name,
      online: d.online,
      pairedAt: d.pairedAt
    }))
  });
});

app.post("/api/pair", (req, res) => {
  const { code, name, consent } = req.body || {};

  if (
    typeof code !== "string" ||
    code !== pairingCode ||
    typeof name !== "string" ||
    name.trim().length < 1 ||
    name.length > 40 ||
    consent !== true
  ) {
    return res.status(400).json({
      error: "Pairing ditolak. Periksa kode dan persetujuan pemilik."
    });
  }

  const id = crypto.randomUUID();
  const token = crypto.randomBytes(32).toString("hex");

  devices.set(token, {
    id,
    name: name.trim(),
    online: false,
    pairedAt: new Date().toISOString()
  });

  pairingCode = String(crypto.randomInt(100000, 1000000));

  res.json({
    success: true,
    id,
    deviceToken: token,
    message: "Perangkat berhasil dipasangkan."
  });
});

wss.on("connection", (ws) => {
  let authenticated = false;
  let device = null;

  const timeout = setTimeout(() => {
    if (!authenticated) ws.close(4001, "Authentication required");
  }, 10000);

  ws.on("message", (raw) => {
    try {
      const data = JSON.parse(raw.toString());

      if (!authenticated) {
        if (
          data.type !== "auth" ||
          typeof data.token !== "string"
        ) {
          ws.close(4002, "Invalid authentication");
          return;
        }

        device = devices.get(data.token);

        if (!device) {
          ws.close(4003, "Invalid device token");
          return;
        }

        authenticated = true;
        clearTimeout(timeout);
        device.online = true;

        ws.send(JSON.stringify({
          type: "authenticated",
          deviceId: device.id
        }));

        return;
      }

      if (data.type === "heartbeat") {
        ws.send(JSON.stringify({ type: "heartbeat_ack" }));
      }
    } catch {
      ws.send(JSON.stringify({ type: "error" }));
    }
  });

  ws.on("close", () => {
    clearTimeout(timeout);
    if (device) device.online = false;
  });
});

const PORT = 3000;

server.listen(PORT, "127.0.0.1", () => {
  console.log("THE WOLF Ω SERVER ONLINE");
  console.log("Local URL: http://127.0.0.1:" + PORT);
  console.log("--------------------------------");
  console.log("--------------------------------");
  console.log("Simpan kedua kode ini secara rahasia.");
});
