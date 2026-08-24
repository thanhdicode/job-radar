import { Bot } from 'grammy';
import type {
  NotificationIntent,
  NotificationReceipt,
  NotificationDispatcher,
} from '@job-radar/contracts';
import { renderAlert } from './renderer.js';
import type { Logger } from '@job-radar/observability';

export interface TelegramNotifierOptions {
  botToken: string;
  alertChatId: string;
  logger?: Logger;
}

export class TelegramNotifier implements NotificationDispatcher {
  private readonly bot: Bot;
  private readonly chatId: string;
  private readonly logger: Logger | undefined;

  constructor(opts: TelegramNotifierOptions) {
    this.bot = new Bot(opts.botToken);
    this.chatId = opts.alertChatId;
    this.logger = opts.logger;
  }

  async send(intent: NotificationIntent): Promise<NotificationReceipt> {
    const telegramRequestStartedAt = new Date();
    try {
      const rendered = renderAlert(intent);
      const result = await this.bot.api.sendMessage(this.chatId, rendered.text, {
        parse_mode: 'HTML',
        reply_markup: rendered.replyMarkup,
        link_preview_options: { is_disabled: true },
      });
      const telegramAcceptedAt = new Date();
      this.logger?.debug(
        { chatId: this.chatId, messageId: result.message_id, opportunityId: intent.opportunityId },
        'telegram alert sent',
      );
      return {
        status: 'SENT',
        externalChatId: String(result.chat?.id ?? this.chatId),
        externalMessageId: String(result.message_id),
        telegramRequestStartedAt,
        telegramAcceptedAt,
      };
    } catch (err) {
      const telegramAcceptedAt = new Date();
      const code = err instanceof Error ? err.name : 'UNKNOWN';
      const message = err instanceof Error ? err.message : String(err);
      this.logger?.warn(
        { code, opportunityId: intent.opportunityId },
        'telegram send failed',
      );
      return {
        status: 'FAILED',
        errorCode: code,
        errorMessage: message,
        telegramRequestStartedAt,
        telegramAcceptedAt,
      };
    }
  }

  async editMessageText(chatId: string, messageId: string, text: string): Promise<boolean> {
    try {
      await this.bot.api.editMessageText(chatId, Number.parseInt(messageId, 10), text, {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
      return true;
    } catch (err) {
      this.logger?.warn(
        { code: err instanceof Error ? err.name : 'UNKNOWN', chatId, messageId },
        'telegram editMessageText failed',
      );
      return false;
    }
  }
}
