/**
 * Shared API response types for the Job Radar control-plane dashboard.
 *
 * These mirror the server-side shapes in apps/server/src/modules/dashboard/dashboard-api.ts.
 * The dashboard is READ-ONLY with respect to the hot path; these types describe
 * control-plane data only. Untrusted server payloads are narrowed at the fetch boundary.
 */

export type Band = 'HOT' | 'WARM' | 'COLD' | 'CRITICAL' | string;

export type OpportunityStatus =
  | 'NEW'
  | 'CONTACTED'
  | 'WON'
  | 'LOST'
  | 'ARCHIVED'
  | string;

export interface AuthStatus {
  authenticated: boolean;
}

export interface BandCount {
  band: Band;
  count: number;
}

export interface SourceCount {
  source: string;
  count: number;
}

export interface NotificationStats {
  sent: number;
  failed: number;
  total: number;
}

export interface OverviewResponse {
  hotCritical24h: number;
  bands: BandCount[];
  topSources: SourceCount[];
  notifications: NotificationStats;
}

export interface LeadRow {
  id: string;
  status: OpportunityStatus;
  current_fast_score: number | null;
  current_band: Band;
  title: string | null;
  canonical_text: string | null;
  first_published_at: string | null;
  first_detected_at: string | null;
  alerted_at: string | null;
  saved: boolean | null;
  created_at: string | null;
  /** Deep link to the ORIGINAL post (latest observation that has one). */
  canonical_url?: string | null;
  /** Boards this job was seen on, e.g. ['jobboard','rss']. */
  sources?: string[] | null;
  /** Cross-source dedup key presence implies merged lead. */
  dedup_key?: string | null;
  source_refs?: Array<{ c: string; u: string; t: string }> | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface LeadsResponse {
  leads: LeadRow[];
  pagination: Pagination;
}

export interface Observation {
  id: string;
  opportunity_id: string;
  connector_type: string;
  source_url: string | null;
  raw_text: string | null;
  canonical_text: string | null;
  author_handle: string | null;
  author_name: string | null;
  connector_received_at: string | null;
  created_at: string | null;
  [key: string]: unknown;
}

export interface ScoreResult {
  id: string;
  observation_id: string;
  fast_score: number | null;
  band: Band | null;
  components: unknown;
  created_at: string | null;
  [key: string]: unknown;
}

export interface NotificationIntent {
  id: string;
  opportunity_id: string;
  channel: string | null;
  status: string | null;
  external_chat_id: string | null;
  external_message_id: string | null;
  attempt_count: number | null;
  last_error_message: string | null;
  telegram_accepted_at: string | null;
  created_at: string | null;
  [key: string]: unknown;
}

export interface OpportunityDetail {
  id: string;
  status: OpportunityStatus;
  current_fast_score: number | null;
  current_band: Band;
  title: string | null;
  canonical_text: string | null;
  first_published_at: string | null;
  first_detected_at: string | null;
  alerted_at: string | null;
  saved: boolean | null;
  created_at: string | null;
  [key: string]: unknown;
}

export interface LeadDetailResponse {
  opportunity: OpportunityDetail;
  observations: Observation[];
  scores: ScoreResult[];
  notifications: NotificationIntent[];
}

export interface SourceRow {
  id: string;
  connectorType: string;
  name: string;
  enabled: boolean;
  status: string;
  accessBasis: string | null;
  accessReviewedAt: string | null;
  lastEventAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  createdAt: string | null;
}

export interface SourcesResponse {
  sources: SourceRow[];
}

export interface Funnel {
  detected: number | string;
  alerted: number | string;
  saved: number | string;
  contacted: number | string;
  won: number | string;
  lost: number | string;
}

export interface AnalyticsResponse {
  funnel: Funnel;
  bySource: SourceCount[];
  byBand: BandCount[];
}

export interface DeviceRow {
  id: string;
  device_name: string | null;
  credential_prefix: string | null;
  app_version: string | null;
  android_version: string | null;
  device_model: string | null;
  capability_level: string | null;
  enabled: boolean | null;
  last_seen_at: string | null;
  last_event_at: string | null;
  notification_count: number | null;
  revoked_at: string | null;
  created_at: string | null;
}

export interface DevicesResponse {
  devices: DeviceRow[];
}

export interface ApiError {
  error: string;
  message?: string;
}
