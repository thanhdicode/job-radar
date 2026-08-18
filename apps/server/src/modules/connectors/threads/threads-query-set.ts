/**
 * Threads keyword-search query set.
 *
 * These queries maximize recall for buyer-intent freelance/software-development
 * opportunities. The existing FastScore pipeline plus hard-negative rules
 * provide precision; queries alone do not determine relevance.
 *
 * Each query has a STABLE id used as a low-cardinality metric label and as the
 * checkpoint/watermark key. Raw query text is never used as a metric label.
 */

export interface ThreadsQuery {
  id: string;
  text: string;
  language: 'vi' | 'en';
}

export const THREADS_PARSER_VERSION = 'threads-1.0.0';

/** Minimum `since` Unix timestamp accepted by the Threads keyword_search API. */
export const THREADS_SINCE_FLOOR_SECONDS = 1688540400;

const VI_QUERIES: ReadonlyArray<Pick<ThreadsQuery, 'id' | 'text'>> = [
  { id: 'q-vi-001', text: 'cần người làm website' },
  { id: 'q-vi-002', text: 'cần làm website' },
  { id: 'q-vi-003', text: 'tìm người làm web' },
  { id: 'q-vi-004', text: 'tìm dev' },
  { id: 'q-vi-005', text: 'cần dev' },
  { id: 'q-vi-006', text: 'tìm coder' },
  { id: 'q-vi-007', text: 'thuê dev' },
  { id: 'q-vi-008', text: 'thuê freelancer' },
  { id: 'q-vi-009', text: 'cần freelancer' },
  { id: 'q-vi-010', text: 'ai nhận làm web' },
  { id: 'q-vi-011', text: 'ai làm website' },
  { id: 'q-vi-012', text: 'bên nào làm website' },
  { id: 'q-vi-013', text: 'cần landing page' },
  { id: 'q-vi-014', text: 'làm landing page' },
  { id: 'q-vi-015', text: 'cần web bán hàng' },
  { id: 'q-vi-016', text: 'cần website công ty' },
  { id: 'q-vi-017', text: 'cần sửa website' },
  { id: 'q-vi-018', text: 'fix website' },
  { id: 'q-vi-019', text: 'web bị lỗi' },
  { id: 'q-vi-020', text: 'cần làm app' },
  { id: 'q-vi-021', text: 'tìm người làm app' },
  { id: 'q-vi-022', text: 'cần tool' },
  { id: 'q-vi-023', text: 'làm tool' },
  { id: 'q-vi-024', text: 'tool automation' },
  { id: 'q-vi-025', text: 'cần bot' },
  { id: 'q-vi-026', text: 'làm bot' },
  { id: 'q-vi-027', text: 'cần crawl data' },
  { id: 'q-vi-028', text: 'crawl dữ liệu' },
  { id: 'q-vi-029', text: 'cần automation' },
  { id: 'q-vi-030', text: 'tích hợp API' },
  { id: 'q-vi-031', text: 'outsource dev' },
  { id: 'q-vi-032', text: 'outsource website' },
];

const EN_QUERIES: ReadonlyArray<Pick<ThreadsQuery, 'id' | 'text'>> = [
  { id: 'q-en-001', text: 'looking for web developer' },
  { id: 'q-en-002', text: 'need a web developer' },
  { id: 'q-en-003', text: 'looking for freelancer' },
  { id: 'q-en-004', text: 'need a freelancer' },
  { id: 'q-en-005', text: 'need a website' },
  { id: 'q-en-006', text: 'looking for website developer' },
  { id: 'q-en-007', text: 'need landing page' },
  { id: 'q-en-008', text: 'looking for app developer' },
  { id: 'q-en-009', text: 'need app developer' },
  { id: 'q-en-010', text: 'looking for developer' },
  { id: 'q-en-011', text: 'need developer' },
  { id: 'q-en-012', text: 'need automation' },
  { id: 'q-en-013', text: 'looking for automation developer' },
  { id: 'q-en-014', text: 'need a bot' },
  { id: 'q-en-015', text: 'looking for someone to build' },
  { id: 'q-en-016', text: 'looking for someone to develop' },
];

/** Build the full query set with language tags. */
export function buildThreadsQuerySet(): readonly ThreadsQuery[] {
  return [
    ...VI_QUERIES.map((q) => ({ ...q, language: 'vi' as const })),
    ...EN_QUERIES.map((q) => ({ ...q, language: 'en' as const })),
  ];
}

/** Default full query set used by the production connector. */
export const THREADS_QUERY_SET: readonly ThreadsQuery[] = buildThreadsQuerySet();

/** Look up a query by id within a set. */
export function findQueryById(
  queries: readonly ThreadsQuery[],
  id: string,
): ThreadsQuery | undefined {
  return queries.find((q) => q.id === id);
}
