import type { Logger } from '@job-radar/observability';
import type { DiscordGatewayTransport } from './discord-gateway-client.js';

export type { DiscordGatewayTransport } from './discord-gateway-client.js';

/**
 * Production Discord Gateway transport using the Node.js built-in `WebSocket`
 * (available in Node >= 21, stable in Node 24).
 *
 * The built-in WebSocket does not support custom headers on connect in all
 * environments; Discord does not require custom headers for bot Gateway
 * connections (the token is sent in the IDENTIFY payload), so this is fine.
 */
export class NodeWebSocketTransport implements DiscordGatewayTransport {
  private ws: WebSocket | null = null;
  private messageHandler: ((data: string) => void) | null = null;
  private closeHandler: ((code: number | undefined, reason: string) => void) | null = null;
  private errorHandler: ((err: unknown) => void) | null = null;
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  async connect(url: string, _opts: { headers?: Record<string, string> }): Promise<void> {
    // Close any existing socket first.
    this.close();
    const ws = new WebSocket(url);
    this.ws = ws;
    await new Promise<void>((resolve, reject) => {
      const onOpen = (): void => {
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
        resolve();
      };
      const onError = (ev: unknown): void => {
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
        reject(new Error(`discord gateway connect failed: ${String(ev)}`));
      };
      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError, { once: true });
    });

    ws.addEventListener('message', (ev: MessageEvent) => {
      const data = typeof ev.data === 'string' ? ev.data : String(ev.data);
      this.messageHandler?.(data);
    });
    ws.addEventListener('close', (ev: CloseEvent) => {
      this.closeHandler?.(ev.code, ev.reason);
    });
    ws.addEventListener('error', (ev: unknown) => {
      this.errorHandler?.(ev);
    });
  }

  send(data: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('discord gateway transport not open');
    }
    this.ws.send(data);
  }

  close(code?: number, reason?: string): void {
    if (this.ws) {
      try {
        this.ws.close(code ?? 1000, reason ?? '');
      } catch (err) {
        this.logger.debug(
          { err: err instanceof Error ? err.message : String(err) },
          'discord gateway transport close error',
        );
      }
      this.ws = null;
    }
  }

  onMessage(handler: (data: string) => void): void {
    this.messageHandler = handler;
  }
  onClose(handler: (code: number | undefined, reason: string) => void): void {
    this.closeHandler = handler;
  }
  onError(handler: (err: unknown) => void): void {
    this.errorHandler = handler;
  }

  isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}
