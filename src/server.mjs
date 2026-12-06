import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { VoiceSafetyVerifier } from "./verifier.mjs";
import { runLoadBenchmark } from "./benchmark.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../frontend/dist");

const fastify = Fastify({ logger: false });
await fastify.register(fastifyWebsocket);

const verifier = new VoiceSafetyVerifier({ concurrency: 32, queueMax: 16384 });

fastify.get("/api/v1/health", async () => ({
  status: "ok",
  runtime: "node",
  workers: verifier.concurrency,
  rules_loaded: verifier.rules.length,
}));

fastify.get("/api/v1/metrics", async () => verifier.snapshot());

fastify.post("/api/v1/audit", async (req, reply) => {
  const { call_id, seq_no, speaker, text, timestamp_ms = 0 } = req.body ?? {};
  if (!call_id || typeof seq_no !== "number" || !["agent", "caller"].includes(speaker) || !text) {
    return reply.code(400).send({ error: "Invalid chunk payload" });
  }
  try {
    const verdict = await verifier.submit(
      { call_id, seq_no, speaker, text, timestamp_ms },
      { waitForVerdict: true }
    );
    return verdict;
  } catch (err) {
    if (err.code === "BACKPRESSURE") return reply.code(503).send({ error: "Queue backpressure limit reached" });
    throw err;
  }
});

fastify.post("/api/v1/audit/batch", async (req, reply) => {
  const chunks = req.body?.chunks;
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return reply.code(400).send({ error: "chunks must be a non-empty array" });
  }
  const verdicts = [];
  for (const c of chunks) {
    const v = await verifier.submit(
      {
        call_id: c.call_id,
        seq_no: Number(c.seq_no),
        speaker: c.speaker,
        text: c.text,
        timestamp_ms: Number(c.timestamp_ms ?? 0),
      },
      { waitForVerdict: true }
    );
    if (v) verdicts.push(v);
  }
  const violationsTotal = verdicts.reduce((acc, v) => acc + v.violations.length, 0);
  return {
    count: verdicts.length,
    violations_total: violationsTotal,
    all_passed: violationsTotal === 0,
    verdicts,
  };
});

fastify.post("/api/v1/benchmark", async (req) => {
  const { num_calls = 2500, chunks_per_call = 4, concurrency = 64 } = req.body ?? {};
  return runLoadBenchmark({
    numCalls: Number(num_calls),
    chunksPerCall: Number(chunks_per_call),
    concurrency: Number(concurrency),
    verifier,
  });
});

fastify.get("/ws/audit", { websocket: true }, (socket) => {
  const unsubscribe = verifier.onVerdict((verdict) => {
    socket.send(JSON.stringify({ type: "verdict", data: verdict }));
  });
  socket.send(JSON.stringify({ type: "snapshot", data: verifier.snapshot() }));

  socket.on("message", async (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      await verifier.submit({
        call_id: String(msg.call_id),
        seq_no: Number(msg.seq_no),
        speaker: String(msg.speaker),
        text: String(msg.text),
        timestamp_ms: Number(msg.timestamp_ms ?? Date.now()),
      });
    } catch {
      // Malformed WS frame ignored safely
    }
  });

  socket.on("close", unsubscribe);
});

if (fs.existsSync(distDir)) {
  await fastify.register(fastifyStatic, { root: distDir, wildcard: false });
}

const port = Number(process.env.PORT ?? 8000);
await fastify.listen({ port, host: "0.0.0.0" });
console.log(`Server listening on http://localhost:${port}`);
