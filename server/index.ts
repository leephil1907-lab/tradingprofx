import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import fastifyStatic from "@fastify/static";
import { pool } from "./db.js";
import { routes } from "./routes.js";
import { marketBus, startMarketData, stopMarketData } from "./market-data.js";

const app = Fastify({ logger: true, trustProxy: process.env.TRUST_PROXY === "true", bodyLimit: 8 * 1024 * 1024 });
await app.register(helmet, { contentSecurityPolicy: false });
await app.register(cors, {
  origin: (process.env.CORS_ORIGIN || "http://localhost:5173").split(",").map((s) => s.trim()),
  credentials: true,
});
await app.register(rateLimit, { max: 240, timeWindow: "1 minute" });
await app.register(websocket);
await routes(app);

// Serve the built client when present (single-service deployment).
const distDir = path.resolve(process.cwd(), "dist");
if (fs.existsSync(path.join(distDir, "index.html"))) {
  await app.register(fastifyStatic, {
    root: distDir,
    prefix: "/",
    wildcard: false,
    cacheControl: true,
    maxAge: "1h",
    setHeaders: (res, filePath) => {
      // Hashed build assets are immutable; the HTML shell must never be cached.
      if (filePath.includes(`${path.sep}assets${path.sep}`)) res.header("Cache-Control", "public, max-age=31536000, immutable");
      else if (filePath.endsWith("index.html")) res.header("Cache-Control", "no-cache");
    },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.raw.url?.startsWith("/v1") || req.raw.url?.startsWith("/health") || req.raw.url?.startsWith("/ready")) {
      return reply.code(404).send({ error: "Not found" });
    }
    if (req.headers.accept?.includes("text/html")) return reply.header("Cache-Control", "no-cache").sendFile("index.html");
    return reply.code(404).send({ error: "Not found" });
  });
}

app.get("/v1/market/stream", { websocket: true }, (socket) => {
  const send = (q: unknown) => {
    if (socket.readyState === 1) socket.send(JSON.stringify({ type: "quote", data: q }));
  };
  const onRisk = (event: unknown) => {
    if (socket.readyState === 1) socket.send(JSON.stringify({ type: "risk", data: event }));
  };
  marketBus.on("quote", send);
  marketBus.on("risk-event", onRisk);
  socket.on("close", () => {
    marketBus.off("quote", send);
    marketBus.off("risk-event", onRisk);
  });
});

const port = Number(process.env.PORT || 8080);
try {
  await app.listen({ port, host: "0.0.0.0" });
  startMarketData();
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
const shutdown = async () => {
  stopMarketData();
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
