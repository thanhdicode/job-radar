import type { Logger } from '@job-radar/observability';
import type { CompiledXRule, RemoteXRule } from './x-types.js';
import { parseRuleMutation, parseRulesList } from './x-schemas.js';
import { XApiError, classifyHttpStatus, classifyNetworkError } from './x-errors.js';

export interface XRuleClientConfig {
  apiBaseUrl: string;
  bearerToken: string;
  requestTimeoutMs: number;
}

export interface XRuleClientDeps {
  fetchImpl?: typeof fetch;
  logger?: Logger;
}

export class XRuleClient {
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: Logger | undefined;

  constructor(
    private readonly cfg: XRuleClientConfig,
    deps: XRuleClientDeps = {},
  ) {
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch;
    this.logger = deps.logger;
  }

  async listRules(signal: AbortSignal): Promise<RemoteXRule[]> {
    const body = await this.requestJson('GET', this.rulesUrl(), undefined, signal);
    try {
      return parseRulesList(body);
    } catch (err) {
      throw new XApiError({
        category: 'MALFORMED_RESPONSE',
        retryable: false,
        status: null,
        safeMessage: `X rules list response malformed: ${(err as Error).message.slice(0, 180)}`,
      });
    }
  }

  async addRules(rules: readonly CompiledXRule[], signal: AbortSignal): Promise<RemoteXRule[]> {
    if (rules.length === 0) return [];
    const body = await this.requestJson(
      'POST',
      this.rulesUrl(),
      {
        add: rules.map((rule) => ({
          value: rule.value,
          tag: rule.tag,
        })),
      },
      signal,
    );
    try {
      return parseRuleMutation(body);
    } catch (err) {
      throw new XApiError({
        category: 'INVALID_RULE',
        retryable: false,
        status: null,
        safeMessage: `X add-rules response malformed or rejected: ${(err as Error).message.slice(0, 180)}`,
      });
    }
  }

  async deleteRules(ids: readonly string[], signal: AbortSignal): Promise<void> {
    if (ids.length === 0) return;
    await this.requestJson(
      'POST',
      this.rulesUrl(),
      {
        delete: { ids },
      },
      signal,
    );
  }

  private rulesUrl(): string {
    return `${this.cfg.apiBaseUrl.replace(/\/$/, '')}/2/tweets/search/stream/rules`;
  }

  private async requestJson(
    method: 'GET' | 'POST',
    url: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<unknown> {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), this.cfg.requestTimeoutMs);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });
    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${this.cfg.bearerToken}`,
            ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          signal: timeoutController.signal,
        });
      } catch (err) {
        if (signal.aborted) throw new XApiError(classifyNetworkError(new Error('aborted')));
        throw new XApiError(classifyNetworkError(err));
      }
      if (!response.ok) {
        throw new XApiError(classifyHttpStatus(response.status, response.headers));
      }
      try {
        return await response.json();
      } catch (err) {
        this.logger?.warn({ method, status: response.status }, 'X rule API returned non-JSON body');
        throw new XApiError({
          category: 'MALFORMED_RESPONSE',
          retryable: false,
          status: response.status,
          safeMessage: `X rule API returned malformed JSON: ${(err as Error).message.slice(0, 160)}`,
        });
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}

