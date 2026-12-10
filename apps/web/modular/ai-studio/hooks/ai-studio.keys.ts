import { queryKeys } from '@/lib/query';

/**
 * Centralized query & mutation keys for the AI Studio domain.
 */
export const aiStudioKeys = {
  all: queryKeys.aiStudio.all,
  generate: queryKeys.aiStudio.generate,
  lastResult: queryKeys.aiStudio.lastResult,
} as const;
