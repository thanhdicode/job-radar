import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { Logger } from '@job-radar/observability';
import { likelyOpportunityCandidate } from '../shared/candidate-gate.js';
import { compileXRules } from './x-rule-compiler.js';
import { reconcileXRules, summarizeXRulePlan, type XRuleMutationClient } from './x-rule-reconciler.js';
import { mapXEvent } from './x-mapper.js';
import type { XStreamClient } from './x-stream-client.js';
import type { XMetrics } from './x-metrics.js';
import { setXStateGauge } from './x-metrics.js';
import type { XStreamEvent } from './x-types.js';
import type { XUsageGuard } from './x-usage-guard.js';
import { XApiError } from './x-errors.js';

export interface XConnectorConfig {
  sourceId: string;
  ruleNamespace: string;
  maxRuleLength: number;
  includeRetweets: boolean;
  includeReplies: boolean;
  languageMode: 'none' | 'hint' | 'strict';
  reconcileOnStart: boolean;
}

export interface XConnectorDeps {
  ruleClient: XRuleMutationClient;
  streamClient: XStreamClient;
  usageGuard: XUsageGuard;
  process: ProcessDeps;
  metrics: XMetrics;
  logger: Logger;
}

export class XConnector {
  private state: ConnectorState = 'STARTING';
  private lastSuccessAt: string | null = null;
  private lastEventAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private readonly abortController = new AbortController();
  private processingChain = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly cfg: XConnectorConfig,
    private readonly deps: XConnectorDeps,
  ) {}

  getState(): ConnectorState {
    return this.state;
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: this.cfg.sourceId,
      ...(this.lastEventAt ? { lastEventAt: this.lastEventAt } : {}),
      ...(this.lastSuccessAt ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.state === 'RUNNING' || this.state === 'CONNECTING') return;
    this.setState('STARTING');
    await this.deps.usageGuard.load();

    const desired = compileXRules(undefined, {
      namespace: this.cfg.ruleNamespace,
      maxRuleLength: this.cfg.maxRuleLength,
      includeRetweets: this.cfg.includeRetweets,
      includeReplies: this.cfg.includeReplies,
      languageMode: this.cfg.languageMode,
    });
    this.deps.metrics.ruleCount.set(desired.length);

    if (this.cfg.reconcileOnStart) {
      this.setState('RECONCILING_RULES');
      try {
        const plan = await reconcileXRules(
          this.deps.ruleClient,
          desired,
          this.cfg.ruleNamespace,
          this.abortController.signal,
        );
        this.deps.metrics.ruleReconcileTotal.labels('success').inc();
        this.deps.metrics.ruleAddTotal.inc(plan.add.length);
        this.deps.metrics.ruleDeleteTotal.inc(plan.delete.length);
        this.deps.logger.info({ plan: summarizeXRulePlan(plan) }, 'X rule reconciliation complete');
      } catch (err) {
        this.recordError(err);
        this.deps.metrics.ruleReconcileTotal.labels('error').inc();
        this.deps.metrics.ruleErrorsTotal.labels(errorCategory(err)).inc();
        if (this.state === 'AUTH_REQUIRED') return;
        this.setState('DEGRADED');
        throw err;
      }
    }

    if (await this.deps.usageGuard.hardLimitReached()) {
      this.setState('COST_LIMIT_REACHED');
      return;
    }

    this.deps.streamClient.onEvent = (event) => {
      this.processingChain = this.processingChain.then(() => this.handleEvent(event)).catch((err) => {
        this.recordError(err);
      });
    };
    this.deps.streamClient.onError = (err) => this.recordError(err);
    this.setState('CONNECTING');
    await this.deps.streamClient.start();
  }

  async stop(reason: string): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.abortController.abort();
    this.setState('STOPPED');
    await this.deps.streamClient.stop(reason);
    await this.processingChain.catch(() => {});
    await this.deps.usageGuard.save();
  }

  private async handleEvent(event: XStreamEvent): Promise<void> {
    const now = new Date();
    this.lastEventAt = now.toISOString();
    this.deps.metrics.postsReceivedTotal.inc();
    const tags = event.matching_rules
      ?.map((rule) => rule.tag)
      .filter((tag) => tag.startsWith(`${this.cfg.ruleNamespace}:`)) ?? [];
    for (const tag of tags) {
      this.deps.metrics.ruleMatchedPostsTotal.labels(tag).inc();
    }

    const usage = await this.deps.usageGuard.recordDeliveredPost(event.data.id);
    if (usage.dailyHardReached || usage.monthlyHardReached) {
      this.setState('COST_LIMIT_REACHED');
      await this.deps.streamClient.stop('x cost hard limit reached');
      return;
    }
    if (usage.dailySoftReached || usage.monthlySoftReached) {
      this.setState('DEGRADED');
    }

    if (!likelyOpportunityCandidate(event.data.text)) {
      this.recordSuccess();
      return;
    }

    this.deps.metrics.candidatesTotal.inc();
    for (const tag of tags) {
      this.deps.metrics.ruleCandidatePostsTotal.labels(tag).inc();
    }

    const raw = mapXEvent(event, { sourceId: this.cfg.sourceId, receivedAt: now });
    const result = await processOpportunity(raw, this.deps.process);
    this.deps.metrics.ingestedTotal.inc();
    if (result.outcome === 'CREATED_AND_ALERTED') {
      for (const tag of tags) {
        this.deps.metrics.ruleAlertPostsTotal.labels(tag).inc();
      }
    }
    this.observeDelay(event, now);
    this.recordSuccess();
  }

  private observeDelay(event: XStreamEvent, receivedAt: Date): void {
    if (!event.data.created_at) return;
    const publishedAt = Date.parse(event.data.created_at);
    if (!Number.isFinite(publishedAt)) return;
    this.deps.metrics.detectionDelaySeconds.observe(Math.max(0, (receivedAt.getTime() - publishedAt) / 1000));
  }

  private recordSuccess(): void {
    this.lastSuccessAt = new Date().toISOString();
    this.lastErrorAt = null;
    this.lastErrorCategory = null;
    if (this.state === 'STARTING' || this.state === 'CONNECTING' || this.state === 'RECONNECTING') {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    this.lastErrorCategory = errorCategory(err);
    if (err instanceof XApiError) {
      if (err.category === 'AUTH_REQUIRED' || err.category === 'FORBIDDEN') {
        this.setState('AUTH_REQUIRED');
      } else if (err.category === 'RATE_LIMITED') {
        this.setState('RATE_LIMITED');
      } else if (err.retryable) {
        this.setState('RECONNECTING');
      } else {
        this.setState('DEGRADED');
      }
      return;
    }
    this.setState('DEGRADED');
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setXStateGauge(this.deps.metrics, state);
  }
}

function errorCategory(err: unknown): string {
  return err instanceof XApiError ? err.category : 'UNKNOWN';
}
