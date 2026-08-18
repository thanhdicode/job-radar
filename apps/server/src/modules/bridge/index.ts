export { BridgeService } from './bridge-service.js';
export type { BridgeServiceDeps } from './bridge-service.js';
export { AndroidBridgeRepository } from './bridge-repository.js';
export type {
  AndroidDevice,
  PairingTokenRow,
  NotificationEventRow,
  CreatePairingTokenInput,
  CreateDeviceInput,
} from './bridge-repository.js';
export { BridgeError, bridgeError } from './bridge-errors.js';
export type { BridgeErrorCode } from './bridge-errors.js';
export {
  pairingRequestSchema,
  notificationEventSchema,
  notificationEventBatchSchema,
  heartbeatSchema,
  deviceAuthHeaderSchema,
} from './bridge-schemas.js';
export type {
  PairingRequest,
  PairingResponse,
  NotificationEventInput,
  NotificationEventBatch,
  HeartbeatInput,
  DeviceAuthHeaders,
} from './bridge-schemas.js';
export { registerBridgeRoutes } from './bridge-routes.js';
export type { BridgeRouteContext } from './bridge-routes.js';
