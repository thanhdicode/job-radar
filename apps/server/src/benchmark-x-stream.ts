import { performance } from 'node:perf_hooks';
import { evaluateCandidate } from './modules/connectors/shared/candidate-gate.js';
import { parseXStreamLine } from './modules/connectors/x/x-stream-client.js';
import { mapXEvent } from './modules/connectors/x/x-mapper.js';

const EVENT_COUNT = 10_000;
const SOURCE_ID = '00000000-0000-0000-0000-000000000033';

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx] ?? 0;
}

function xLine(i: number): string {
  const hot = i % 100 === 0;
  const en = i % 67 === 0;
  const text = hot
    ? 'Cần người làm website bán hàng, budget 5tr, ib báo giá.'
    : en
      ? 'Looking for a web developer to build a landing page. DM quote.'
      : `General post ${i} about tech news and life, no buyer intent.`;
  return JSON.stringify({
    data: {
      id: String(1000000 + i),
      text,
      author_id: '42',
      created_at: new Date(Date.now() - 10_000).toISOString(),
      lang: hot ? 'vi' : 'en',
      conversation_id: String(900000 + i),
      edit_history_tweet_ids: [String(1000000 + i)],
    },
    matching_rules: [{ id: 'rule-1', tag: hot ? 'jobradar:v1:vi:web:01' : 'jobradar:v1:en:web:01' }],
    includes: { users: [{ id: '42', username: 'buyer_test', name: 'Buyer Test' }] },
  });
}

const parserLatencies: number[] = [];
const gateLatencies: number[] = [];
const mapLatencies: number[] = [];
let parsed = 0;
let candidates = 0;
const start = performance.now();

for (let i = 0; i < EVENT_COUNT; i++) {
  const parseStart = performance.now();
  const frame = parseXStreamLine(xLine(i), 1024 * 1024);
  parserLatencies.push(performance.now() - parseStart);
  if (frame.kind !== 'event') continue;
  parsed++;
  const gateStart = performance.now();
  const candidate = evaluateCandidate(frame.event.data.text).candidate;
  gateLatencies.push(performance.now() - gateStart);
  if (!candidate) continue;
  candidates++;
  const mapStart = performance.now();
  mapXEvent(frame.event, { sourceId: SOURCE_ID, receivedAt: new Date() });
  mapLatencies.push(performance.now() - mapStart);
}

const elapsed = performance.now() - start;

console.log(JSON.stringify({
  benchmark: 'x-synthetic-stream-parser-gate-mapper',
  events: EVENT_COUNT,
  parsed,
  eventsPerSecond: Math.round((EVENT_COUNT / elapsed) * 1000),
  parserP50Ms: Number(percentile(parserLatencies, 0.50).toFixed(4)),
  parserP95Ms: Number(percentile(parserLatencies, 0.95).toFixed(4)),
  parserP99Ms: Number(percentile(parserLatencies, 0.99).toFixed(4)),
  candidateGateP50Ms: Number(percentile(gateLatencies, 0.50).toFixed(4)),
  candidateGateP95Ms: Number(percentile(gateLatencies, 0.95).toFixed(4)),
  candidateGateP99Ms: Number(percentile(gateLatencies, 0.99).toFixed(4)),
  mapperP50Ms: Number(percentile(mapLatencies, 0.50).toFixed(4)),
  mapperP95Ms: Number(percentile(mapLatencies, 0.95).toFixed(4)),
  mapperP99Ms: Number(percentile(mapLatencies, 0.99).toFixed(4)),
  candidateCount: candidates,
  rejectionCount: parsed - candidates,
}, null, 2));

