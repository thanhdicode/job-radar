/**
 * Live smoke test for the job boards client (run manually):
 *   pnpm --filter @job-radar/server exec tsx src/modules/connectors/jobboards/smoke.ts
 */
import { createLogger } from '@job-radar/observability';
import { JobBoardsClient } from './jobboards-client.js';
import { mapJobBoardPostToRawEvent } from './jobboards-mapper.js';

const logger = createLogger({ level: 'silent' });
const client = new JobBoardsClient({ logger, timeoutMs: 15000 });

const sources = [
  { provider: 'remotive' as const, enabled: true },
  { provider: 'remoteok' as const, enabled: true },
  { provider: 'jobicy' as const, enabled: true },
  { provider: 'himalayas' as const, enabled: true },
  { provider: 'themuse' as const, enabled: true },
  { provider: 'workingnomads' as const, enabled: true },
  { provider: 'landingjobs' as const, enabled: true },
  { provider: 'mycareersfuture' as const, enabled: true, mcfSearch: 'developer' },
  { provider: 'hackernews' as const, enabled: true, query: 'who is hiring OR freelance developer' },
  { provider: 'smartrecruiters' as const, enabled: true, company: 'deliveryhero', name: 'Delivery Hero' },
];

for (const source of sources) {
  try {
    const posts = await client.fetchPosts(source);
    const event = posts.length > 0 ? mapJobBoardPostToRawEvent(posts[0]!) : null;
    console.log(
      `[smoke] ${source.provider}: ${posts.length} posts | first: ${event?.content.title?.slice(0, 60)} | id=${event?.sourceEventId}`,
    );
  } catch (err) {
    console.error(`[smoke] ${source.provider}: FAILED - ${err instanceof Error ? err.message : String(err)}`);
  }
}
