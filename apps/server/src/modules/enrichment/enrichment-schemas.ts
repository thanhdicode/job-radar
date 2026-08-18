import { z } from 'zod';

/**
 * Zod schemas for AI enrichment provider input/output.
 * Every provider output must pass Zod validation.
 * Invalid AI output is stored as a failure, never corrupts the opportunity.
 */

export const enrichmentInputSchema = z.object({
  opportunityId: z.string().uuid(),
  observationId: z.string().uuid(),
  text: z.string().min(1).max(8192),
  sourceConnectorType: z.string(),
  communityName: z.string().optional(),
  languageHint: z.string().optional(),
});

export type EnrichmentInput = z.infer<typeof enrichmentInputSchema>;

export const enrichmentResultSchema = z.object({
  buyerIntentConfidence: z.number().min(0).max(1),
  projectType: z.string().max(128).optional(),
  servicesNeeded: z.array(z.string().max(128)).max(20).default([]),
  technologies: z.array(z.string().max(128)).max(20).default([]),
  budget: z
    .object({
      amount: z.number().min(0).optional(),
      currency: z.string().max(8).optional(),
      text: z.string().max(256).optional(),
    })
    .optional(),
  urgency: z.enum(['low', 'medium', 'high', 'critical', 'unknown']).default('unknown'),
  deadline: z.string().max(128).optional(),
  location: z.string().max(128).optional(),
  remoteAllowed: z.boolean().optional(),
  contactMethods: z.array(z.string().max(128)).max(10).default([]),
  projectComplexity: z.enum(['simple', 'moderate', 'complex', 'unknown']).default('unknown'),
  spamProbability: z.number().min(0).max(1).default(0),
  leadSummary: z.string().max(1024).optional(),
  suggestedReply: z.string().max(4096).optional(),
  tokensUsed: z.number().int().min(0).optional(),
  estimatedCostUsd: z.number().min(0).optional(),
});

export type EnrichmentResult = z.infer<typeof enrichmentResultSchema>;

export const enrichmentFailureSchema = z.object({
  opportunityId: z.string().uuid(),
  error: z.string(),
  errorType: z.enum([
    'TIMEOUT',
    'INVALID_OUTPUT',
    'PROVIDER_ERROR',
    'COST_CAP_EXCEEDED',
    'RATE_LIMITED',
    'SCHEMA_VALIDATION_FAILED',
    'UNKNOWN',
  ]),
  timestamp: z.string(),
});

export type EnrichmentFailure = z.infer<typeof enrichmentFailureSchema>;
