import pino from 'pino';

export interface LoggerOptions {
  level?: string;
  isProduction?: boolean;
}

export function createLogger(opts: LoggerOptions = {}): pino.Logger {
  return pino({
    level: opts.level ?? 'info',
    redact: {
      paths: [
        '*.token',
        '*.secret',
        '*.password',
        '*.botToken',
        '*.webhookSecret',
        '*.accessToken',
        '*.appSecret',
        '*.authorization',
        '*.Authorization',
        'env.TELEGRAM_BOT_TOKEN',
        'env.TELEGRAM_WEBHOOK_SECRET',
        'env.THREADS_ACCESS_TOKEN',
        'env.THREADS_APP_SECRET',
        'env.DATABASE_URL',
        'env.VALKEY_URL',
        'env.SESSION_SECRET',
        'env.ENRICHMENT_API_KEY',
        'botToken',
        'webhookSecret',
        'accessToken',
        'appSecret',
      ],
      censor: '[REDACTED]',
    },
    ...(opts.isProduction
      ? {}
      : {
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'SYS:standard' },
          },
        }),
  });
}

export type Logger = pino.Logger;
