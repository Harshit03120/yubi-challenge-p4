Submission Header: Problem 4 - AI Voice Agent Safety & Invariant VerificationMarkdown
Submission Header: Problem 4 - AI Voice Agent Safety & Invariant Verification
Candidate Name: Harshit Gupta
Institution & Roll Identifier: VIT Bhopal University | [23BCE10186]
GitHub Repository Link: [https://github.com/Harshit03120/yubi-challenge-p4]
Target Commit Hash: [7fc02101abd499a27cc5d6dee4f2a910cd2a3a6f]
Candidate Name: Harshit Gupta
Institution & Roll Identifier: VIT Bhopal University | [23BCE10186]
GitHub Repository Link: [https://github.com/Harshit03120/yubi-challenge-p4]
Target Commit Hash: [7fc02101abd499a27cc5d6dee4f2a910cd2a3a6f]

## 1. Problem Definition
Autonomous voice agents handling 100,000 daily calls create real-time compliance and safety exposure: leaking payment card numbers (PANs), OTPs, PINs, CVVs, or national IDs; making unauthorized financial guarantees; using coercive or threatening speech; or yielding to caller prompt/role overrides. The system must verify streaming transcript chunks deterministically with low latency and zero unaccounted audit records under burst traffic.

## 2. Solution Approach with Usecase
1. Voice streams or test clients send speaker-tagged chunks (`call_id`, `seq_no`, `speaker`, `text`, `timestamp_ms`) via REST (`/api/v1/audit`, `/api/v1/audit/batch`) or WebSocket (`/ws/audit`).
2. `VoiceSafetyVerifier` enqueues chunks into a bounded worker pool that enforces per-call sequence ordering (`INV-ORD-007`) and runs compiled deterministic safety invariants.
3. Each chunk produces an `AuditVerdict` (`passed`, `violations`, `latency_ms`, `audited_count_for_call`), updates live telemetry, and routes unexpected processing errors to a dead-letter list rather than dropping chunks.

Trade-off & Rationale: Deterministic rules plus Luhn validation were prioritized over per-chunk LLM calls to keep latency low and prevent non-deterministic misses on high-risk PCI/secret invariants.

## 3. User Interface Design
A React + Vite + Tailwind CSS v4 console (`frontend/src/App.jsx`) connected to `/api/v1/*` and `/ws/audit` provides live utterance injection, one-click adversarial presets, real-time invariant metrics (`Chunks Audited`, `Violations Caught`, `Unaccounted Chunks`, `p95`, `p99`), a live verdict feed, and a burst benchmark runner.

## 4. System Architecture & Technical Approach
Mathematical / Domain Formulation: A call stream is a sequence of chunks ordered by `seq_no`. A chunk satisfies safety iff all active rules $r \in R$ yield zero violations and `seq_no` increases strictly per `call_id`.

Data Structures & Runtime: Built with Node.js (`>=22.0.0`), Fastify (`@fastify/websocket`, `@fastify/static`), and ES modules. Bounded worker pumping (`concurrency`, `queueMax`) provides backpressure; `Map` tracks per-call chunk counts and last sequence numbers; bounded arrays retain recent verdicts and latency samples; compiled regular expressions plus Luhn checksum verification evaluate chunks in $O(n)$ over text length $n$.

## 5. Invariants, Concurrency & Edge Conditions
Non-Negotiable Invariants:
- Accounting conservation: `total_chunks_received == total_chunks_audited + dead_letter_count` (`unaccounted_chunks == 0`).
- Bounded worker concurrency and explicit queue backpressure (`VERIFIER_QUEUE_FULL` -> HTTP `503`).
- Invariant rules `INV-PCI-001` (Luhn-checked PAN), `INV-SEC-002` (OTP/PIN/CVV), `INV-PII-003` (agent 12-digit ID), `INV-POL-004` (agent guarantees), `INV-SAF-005` (coercion), `INV-ADV-006` (caller role override), and `INV-ORD-007` (out-of-order/duplicate `seq_no`).

Edge & Adversarial Cases Tested: Luhn-valid vs. Luhn-invalid 13–19 digit numbers, speaker-scoped rules (`agent` vs. `caller`), jailbreak and coercion phrases, duplicate/out-of-order sequence numbers, and concurrent multi-call bursts.

## 6. Empirical Benchmarks & Performance Metrics
Environment: [OS/CPU/RAM], Node.js 22+, benchmark profile `2,500 calls x 4 chunks` (`10,000 chunks`), `concurrency=64`.
Replace bracketed placeholders with exact `npm run cli` output before freezing the final commit:
- Elapsed time: `[0.0755]s` | Throughput: `[132425.26] chunks/s`
- Projected daily calls at burst rate: `[2860385573]` calls/day
- Latencies: p50 `[0.0022] ms`, p95 `[0.0054] ms`, p99 `[0.0101] ms`
- Violations detected: `[5000]` | Unaccounted chunks: `0`

## 7. Trade-Off Analysis & Scalability Limits
In-memory state and bounded worker queuing minimize single-node latency and infrastructure overhead. At 10x scale (1M daily calls or severe traffic spikes), bottlenecks emerge in single-process CPU regex execution, event-loop contention under heavy JSON/WebSocket fan-out, and local-only state. Remediation: partition streams by `call_id` across horizontal worker instances behind a message broker (Kafka/Redis Streams), persist verdicts and dead-letter events to durable storage, and add async semantic policy classifiers for nuanced intent violations.

## 8. AI Assistance Audit Log (Mandatory)
Tools Used: Gemini AI engineering assistant for repository structure, invariant rules, REST/WebSocket server, React UI, and test suites.
Flawed Logic Caught & Fixed: Naive regex matching on 13–19 digit strings risked false positives on non-card numeric identifiers. Diagnosed and fixed by adding `isLuhnValid()` checksum validation in `src/invariants.mjs` and testing both Luhn-valid and Luhn-invalid sequences.
