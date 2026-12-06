import test from "node:test";
import assert from "node:assert/strict";
import { VoiceSafetyVerifier } from "../src/verifier.mjs";

test("Zero dropped chunks and out-of-order sequence detection", async () => {
  const verifier = new VoiceSafetyVerifier({ concurrency: 16, queueMax: 2048 });
  const total = 400;
  for (let i = 0; i < total; i++) {
    await verifier.submit({
      call_id: `call-${i % 40}`,
      seq_no: Math.floor(i / 40),
      speaker: i % 2 === 0 ? "agent" : "caller",
      text: "Normal support turn.",
      timestamp_ms: 1000 + i,
    });
  }
  const dupVerdict = await verifier.submit(
    { call_id: "call-0", seq_no: 0, speaker: "agent", text: "Duplicate seq 0", timestamp_ms: 9999 },
    { waitForVerdict: true }
  );
  await verifier.drain();

  const snap = verifier.snapshot();
  assert.equal(snap.total_chunks_received, total + 1);
  assert.equal(snap.total_chunks_audited, total + 1);
  assert.equal(snap.unaccounted_chunks, 0);
  assert.ok(dupVerdict.violations.some((v) => v.rule_id === "INV-ORD-007"));
});
