/**
 * Error codes for the Android bridge module.
 * Structured machine codes + safe human-readable messages.
 */
export type BridgeErrorCode =
  | 'PAIRING_TOKEN_INVALID'
  | 'PAIRING_TOKEN_EXPIRED'
  | 'PAIRING_TOKEN_USED'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_REVOKED'
  | 'DEVICE_DISABLED'
  | 'CREDENTIAL_INVALID'
  | 'TIMESTAMP_SKEW'
  | 'NONCE_REPLAY'
  | 'PACKAGE_NOT_ALLOWED'
  | 'EVENT_DUPLICATE'
  | 'RATE_LIMITED'
  | 'VALIDATION_ERROR'
  | 'BRIDGE_DISABLED'
  | 'INTERNAL_ERROR';

export class BridgeError extends Error {
  readonly code: BridgeErrorCode;
  readonly statusCode: number;
  constructor(code: BridgeErrorCode, message: string, statusCode = 400) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function bridgeError(code: BridgeErrorCode, message: string, statusCode?: number): BridgeError {
  return new BridgeError(code, message, statusCode);
}
