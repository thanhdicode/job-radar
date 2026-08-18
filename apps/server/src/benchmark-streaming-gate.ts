import { performance } from 'node:perf_hooks';
import { evaluateCandidate } from './modules/connectors/shared/candidate-gate.js';

const EVENT_COUNT = 10_000;

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx] ?? 0;
}

function eventText(i: number): string {
  if (i % 100 === 0) {
    return 'Cần dev làm landing page bán hàng, cần gấp, inbox báo giá.';
  }
  if (i % 67 === 0) {
    return 'Looking for a freelancer to build a small dashboard. DM with quote.';
  }
  if (i % 41 === 0) {
    return 'Website này đẹp quá, mọi người tham khảo.';
  }
  return `Daily chatter ${i}: coffee, product news, tutorials, and unrelated social text.`;
}

const latencies: number[] = [];
let candidates = 0;
let rejections = 0;
const memStart = process.memoryUsage().heapUsed;
const start = performance.now();

for (let i = 0; i < EVENT_COUNT; i++) {
  const text = eventText(i).normalize('NFKC');
  const gateStart = performance.now();
  const result = evaluateCandidate(text);
  latencies.push(performance.now() - gateStart);
  if (result.candidate) candidates++;
  else rejections++;
}

const elapsed = performance.now() - start;
const memEnd = process.memoryUsage().heapUsed;

console.log(JSON.stringify({
  benchmark: 'phase2-streaming-candidate-gate',
  events: EVENT_COUNT,
  eventsPerSecond: Math.round((EVENT_COUNT / elapsed) * 1000),
  candidateGateP50Ms: Number(percentile(latencies, 0.50).toFixed(4)),
  candidateGateP95Ms: Number(percentile(latencies, 0.95).toFixed(4)),
  candidateGateP99Ms: Number(percentile(latencies, 0.99).toFixed(4)),
  candidateCount: candidates,
  rejectionCount: rejections,
  heapDeltaBytes: memEnd - memStart,
}, null, 2));

