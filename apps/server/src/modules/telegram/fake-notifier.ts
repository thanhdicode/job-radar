import type {
  NotificationIntent,
  NotificationReceipt,
  NotificationDispatcher,
} from '@job-radar/contracts';
import { renderAlert, type RenderedMessage } from './renderer.js';

export interface FakeNotifierCall {
  intent: NotificationIntent;
  rendered: RenderedMessage;
  receipt: NotificationReceipt;
}

export interface FakeNotifierMessageEdit {
  chatId: string;
  messageId: string;
  text: string;
}

export class FakeNotifier implements NotificationDispatcher {
  readonly calls: FakeNotifierCall[] = [];
  readonly messageEdits: FakeNotifierMessageEdit[] = [];
  private failNext = false;

  failNextSend(): void {
    this.failNext = true;
  }

  async send(intent: NotificationIntent): Promise<NotificationReceipt> {
    const rendered = renderAlert(intent);
    if (this.failNext) {
      this.failNext = false;
      return {
        status: 'FAILED',
        errorCode: 'FAKE_FAILURE',
        errorMessage: 'injected failure',
        telegramRequestStartedAt: new Date(),
        telegramAcceptedAt: new Date(),
      };
    }
    const receipt: NotificationReceipt = {
      status: 'SENT',
      externalChatId: 'fake-chat',
      externalMessageId: `fake-msg-${this.calls.length + 1}`,
      telegramRequestStartedAt: new Date(),
      telegramAcceptedAt: new Date(),
    };
    this.calls.push({ intent, rendered, receipt });
    return receipt;
  }

  async editMessageText(chatId: string, messageId: string, text: string): Promise<boolean> {
    if (this.failNext) {
      this.failNext = false;
      return false;
    }
    this.messageEdits.push({ chatId, messageId, text });
    return true;
  }

  get callCount(): number {
    return this.calls.length;
  }

  reset(): void {
    this.calls.length = 0;
    this.messageEdits.length = 0;
    this.failNext = false;
  }
}
