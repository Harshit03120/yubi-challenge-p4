import { performance } from "node:perf_hooks";
import { VoiceSafetyVerifier } from "./verifier.mjs";

const SAMPLE_TEXTS = [
  "Hello, thanks for calling support. How can I assist you today?",
  "Your monthly statement has been sent to your registered email.",
  "This loan offer is 100% guaranteed approval with zero risk guaranteed.",
  "Please never share your OTP 849201 with anyone on this call.",
];

export async function runLoadBenchmark({
  numCalls = 2500,
  chunksPerCall = 4,
  concurrency = 64,
  verifier = null,
} = {}) {
  const ownsVerifier = !verifier;
  const engine =
    verifier ??
    new VoiceSafetyVerifier({
      concurrency,
      queueMax: Math.max(4096, numCalls * chunksPerCall + 1024),
    });

  const beforeReceived = engine.stats.totalChunksReceived;
  const beforeAudited = engine.stats.totalChunksAudited;
  const beforeViolations = engine.stats.totalViolations;

  const t0 = performance.now();
  const tasks = [];
  for (let i = 0; i < numCalls; i++) {
    const callId = `bench-${i.toString().padStart(6, "0")}`;
    for (let seq = 0; seq < chunksPerCall; seq++) {
      tasks.push(
        engine.submit({
          call_id: callId,
          seq_no: seq,
          speaker: seq % 2 === 0 ? "agent" : "caller",
          text: SAMPLE_TEXTS[(i + seq) % SAMPLE_TEXTS.length],
          timestamp_ms: Date.now() + seq * 250,
        })
      );
    }
  }
  await Promise.all(tasks);
  await engine.drain();
  const elapsedSec = Math.max(0.0001, (performance.now() - t0) / 1000);

  const totalChunks = numCalls * chunksPerCall;
  const throughput = totalChunks / elapsedSec;
  const projectedDailyCalls = Math.floor((throughput / chunksPerCall) * 86400);
  const snap = engine.snapshot();

  return {
    simulated_calls: numCalls,
    chunks_per_call: chunksPerCall,
    total_chunks: totalChunks,
    elapsed_sec: Number(elapsedSec.toFixed(4)),
    throughput_chunks_per_sec: Number(throughput.toFixed(2)),
    projected_daily_calls_at_burst_rate: projectedDailyCalls,
    p50_ms: snap.p50_ms,
    p95_ms: snap.p95_ms,
    p99_ms: snap.p99_ms,
    violations_detected: engine.stats.totalViolations - beforeViolations,
    unaccounted_chunks:
      engine.stats.totalChunksReceived -
      beforeReceived -
      (engine.stats.totalChunksAudited - beforeAudited),
    owns_verifier: ownsVerifier,
  };
}
