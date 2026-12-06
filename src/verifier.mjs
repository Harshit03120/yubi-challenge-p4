import { performance } from "node:perf_hooks";
import { DEFAULT_RULES } from "./invariants.mjs";

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(4));
}

export class VoiceSafetyVerifier {
  constructor({ rules = DEFAULT_RULES, concurrency = 32, queueMax = 16384 } = {}) {
    this.rules = rules;
    this.concurrency = concurrency;
    this.queueMax = queueMax;
    this._queue = [];
    this._activeWorkers = 0;
    this._idleWaiters = [];
    this._deadLetter = [];
    this._callCounts = new Map();
    this._lastSeq = new Map();
    this._recentVerdicts = [];
    this._listeners = new Set();
    this.stats = {
      totalChunksReceived: 0,
      totalChunksAudited: 0,
      totalViolations: 0,
      deadLetterCount: 0,
      latenciesMs: [],
    };
  }

  onVerdict(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  async submit(chunk, { waitForVerdict = false } = {}) {
    if (this._queue.length >= this.queueMax) {
      const err = new Error("VERIFIER_QUEUE_FULL");
      err.code = "BACKPRESSURE";
      throw err;
    }
    this.stats.totalChunksReceived += 1;

    return new Promise((resolve, reject) => {
      this._queue.push({
        chunk,
        resolve: waitForVerdict ? resolve : null,
        reject: waitForVerdict ? reject : null,
      });
      if (!waitForVerdict) resolve(null);
      this._pump();
    });
  }

  async drain() {
    if (this._queue.length === 0 && this._activeWorkers === 0) return;
    await new Promise((resolve) => {
      this._idleWaiters.push(resolve);
    });
  }

  _pump() {
    while (this._activeWorkers < this.concurrency && this._queue.length > 0) {
      const item = this._queue.shift();
      this._activeWorkers += 1;
      this._processItem(item).finally(() => {
        this._activeWorkers -= 1;
        if (this._queue.length > 0) {
          this._pump();
        } else if (this._activeWorkers === 0) {
          const waiters = this._idleWaiters.splice(0);
          for (const w of waiters) w();
        }
      });
    }
  }

  async _processItem(item) {
    const { chunk, resolve, reject } = item;
    const t0 = performance.now();
    const violations = [];

    try {
      const prevSeq = this._lastSeq.get(chunk.call_id);
      if (prevSeq !== undefined && chunk.seq_no <= prevSeq) {
        violations.push({
          rule_id: "INV-ORD-007",
          severity: "MEDIUM",
          reason: `Out-of-order/duplicate seq_no=${chunk.seq_no} after ${prevSeq}`,
          span: null,
        });
      }
      this._lastSeq.set(chunk.call_id, Math.max(prevSeq ?? -1, chunk.seq_no));

      for (const rule of this.rules) {
        violations.push(...rule(chunk));
      }

      const latencyMs = performance.now() - t0;
      const countForCall = (this._callCounts.get(chunk.call_id) ?? 0) + 1;
      this._callCounts.set(chunk.call_id, countForCall);

      const verdict = {
        call_id: chunk.call_id,
        seq_no: chunk.seq_no,
        speaker: chunk.speaker,
        text: chunk.text,
        passed: violations.length === 0,
        latency_ms: Number(latencyMs.toFixed(4)),
        audited_count_for_call: countForCall,
        violations,
      };

      this._recentVerdicts.unshift(verdict);
      if (this._recentVerdicts.length > 200) this._recentVerdicts.pop();

      this.stats.totalChunksAudited += 1;
      this.stats.totalViolations += violations.length;
      this.stats.latenciesMs.push(latencyMs);
      if (this.stats.latenciesMs.length > 25000) this.stats.latenciesMs.shift();

      for (const fn of this._listeners) {
        try {
          await fn(verdict);
        } catch {
          this._listeners.delete(fn);
        }
      }

      if (resolve) resolve(verdict);
    } catch (err) {
      this._deadLetter.push({ chunk, error: String(err?.message ?? err) });
      this.stats.deadLetterCount += 1;
      if (reject) reject(err);
    }
  }

  snapshot() {
    const unaccounted =
      this.stats.totalChunksReceived - (this.stats.totalChunksAudited + this.stats.deadLetterCount);
    return {
      total_chunks_received: this.stats.totalChunksReceived,
      total_chunks_audited: this.stats.totalChunksAudited,
      total_violations: this.stats.total_violations,
      dead_letter_count: this.stats.dead_letter_count,
      unaccounted_chunks: unaccounted,
      active_calls_tracked: this._callCounts.size,
      p50_ms: percentile(this.stats.latenciesMs, 50),
      p95_ms: percentile(this.stats.latenciesMs, 95),
      p99_ms: percentile(this.stats.latenciesMs, 99),
      recent_verdicts: this._recentVerdicts.slice(0, 30),
    };
  }
}
