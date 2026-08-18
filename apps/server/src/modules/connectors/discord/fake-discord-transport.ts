import type { DiscordGatewayTransport } from './discord-gateway-client.js';

/**
 * In-memory fake Discord Gateway transport for unit/integration tests.
 *
 * Tests drive the Gateway protocol by calling `serverSend` to inject events
 * and `serverClose` to simulate close. The connector sends IDENTIFY/RESUME/
 * HEARTBEAT via `send`, which are captured for assertions.
 */
export class FakeDiscordTransport implements DiscordGatewayTransport {
  private messageHandler: ((data: string) => void) | null = null;
  private closeHandler: ((code: number | undefined, reason: string) => void) | null = null;
  private errorHandler: ((err: unknown) => void) | null = null;
  private open = false;
  readonly sentMessages: string[] = [];

  async connect(_url: string, _opts: { headers?: Record<string, string> }): Promise<void> {
    this.open = true;
  }

  send(data: string): void {
    if (!this.open) throw new Error('fake transport not open');
    this.sentMessages.push(data);
  }

  close(code?: number, reason?: string): void {
    this.open = false;
    // Don't invoke close handler here — the connector calls close() during
    // shutdown. The test simulates server-initiated closes via serverClose().
    void code;
    void reason;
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
    return this.open;
  }

  /** Test helper: inject a server-sent event as a JSON string. */
  serverSend(data: string): void {
    if (!this.open) return;
    this.messageHandler?.(data);
  }

  /** Test helper: inject a server-sent event as an object. */
  serverSendJson(obj: unknown): void {
    this.serverSend(JSON.stringify(obj));
  }

  /** Test helper: simulate a server-initiated close. */
  serverClose(code: number | undefined, reason: string): void {
    this.open = false;
    this.closeHandler?.(code, reason);
  }

  /** Test helper: simulate a transport error. */
  serverError(err: unknown): void {
    this.errorHandler?.(err);
  }

  /** Test helper: read the last sent message parsed as JSON. */
  lastSentJson(): unknown {
    const last = this.sentMessages[this.sentMessages.length - 1];
    return last ? JSON.parse(last) : undefined;
  }

  /** Test helper: find a sent message by op code. */
  sentByOp(op: number): unknown[] {
    return this.sentMessages
      .map((s) => JSON.parse(s) as { op: number })
      .filter((m) => m.op === op);
  }

  reset(): void {
    this.sentMessages.length = 0;
    this.open = false;
  }
}
