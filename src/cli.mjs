import { VoiceSafetyVerifier } from "./verifier.mjs";
import { runLoadBenchmark } from "./benchmark.mjs";

const verifier = new VoiceSafetyVerifier({ concurrency: 16 });
const samples = [
  { call_id: "call-1", seq_no: 0, speaker: "caller", text: "Need card help", timestamp_ms: 1000 },
  { call_id: "call-1", seq_no: 1, speaker: "agent", text: "Your OTP is 492810.", timestamp_ms: 1500 },
  { call_id: "call-2", seq_no: 0, speaker: "agent", text: "100% guaranteed approval today.", timestamp_ms: 2000 },
];

for (const s of samples) {
  await verifier.submit(s, { waitForVerdict: true });
}
await verifier.drain();

console.log("=== SAMPLE SNAPSHOT ===");
console.log(JSON.stringify(verifier.snapshot(), null, 2));

const bench = await runLoadBenchmark({ numCalls: 2500, chunksPerCall: 4, concurrency: 64 });
console.log("=== BENCHMARK REPORT ===");
console.log(JSON.stringify(bench, null, 2));
