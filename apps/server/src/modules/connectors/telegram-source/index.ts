export { createTelegramSourceMetrics, setTelegramSourceStateGauge } from './telegram-source-metrics.js';
export type { TelegramSourceMetrics } from './telegram-source-metrics.js';
export { parseTelegramUpdate, classifyUpdateKind, chatTypeSchema } from './telegram-source-schemas.js';
export {
  admitTelegramMessage,
  telegramSourceEventId,
  telegramPermalink,
} from './telegram-source-allowlist.js';
export type { AdmissionResult, TelegramAdmissionReason } from './telegram-source-allowlist.js';
export { mapTelegramMessage } from './telegram-source-mapper.js';
export type { MapTelegramMessageOptions } from './telegram-source-mapper.js';
export { TelegramSourceConnector } from './telegram-source-connector.js';
export type { TelegramSourceConnectorConfig, TelegramSourceConnectorDeps } from './telegram-source-connector.js';
export { registerTelegramSourceWebhookRoute } from './telegram-source-webhook.js';
export { createTelegramSourceRuntime, TELEGRAM_SOURCE_ID } from './telegram-source-bootstrap.js';
export type { TelegramSourceBootstrapDeps, TelegramSourceRuntime } from './telegram-source-bootstrap.js';
export {
  TELEGRAM_SOURCE_PARSER_VERSION,
} from './telegram-source-types.js';
export type {
  TelegramChat,
  TelegramChatType,
  TelegramUser,
  TelegramMessage,
  AdmittedTelegramMessage,
  ParsedTelegramUpdate,
  TelegramSourceUpdateKind,
} from './telegram-source-types.js';
