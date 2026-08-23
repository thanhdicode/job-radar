export { FeedbackService, saveFeedbackToDb } from './feedback-service.js';
export { registerFeedbackRoutes } from './feedback-routes.js';
export { createFeedbackMetrics } from './feedback-metrics.js';
export { MIN_WEIGHT, MAX_WEIGHT } from './feedback-service.js';
export type {
  FeedbackServiceDeps,
  CategoryWeights,
  WeightAdjustments,
} from './feedback-service.js';
export type { FeedbackRouteContext } from './feedback-routes.js';
export type { FeedbackMetrics } from './feedback-metrics.js';
