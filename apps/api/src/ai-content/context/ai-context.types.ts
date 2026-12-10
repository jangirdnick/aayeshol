import type { AITargetPlatform, AILanguage, ToneDnaInput } from '../dto/generate-content.dto.js';
import type { AuxOutput } from '../agents/priority-1/aux.types.js';
import type { GeneratedPlatformPost } from '../types/ai-content.types.js';
import type { PlatformScheduleRecommendation } from '../agents/priority-3/scheduler.types.js';

/**
 * Key under which the entire AI Generation Context is held in AsyncLocalStorage (CLS).
 */
export const AI_CONTENT_CONTEXT_KEY = 'AI_CONTENT_PIPELINE_CONTEXT';

/**
 * Priority 1 Held Output Context
 */
export interface Priority1Context {
  master_title: string;
  tone_dna: AuxOutput['tone_dna'];
  core_angles: string[];
  meta?: {
    modelUsed?: string;
    executionTimeMs?: number;
  };
}

/**
 * Priority 2 Held Output Context
 */
export interface Priority2Context {
  posts: Map<AITargetPlatform, GeneratedPlatformPost>;
  meta?: {
    modelsUsed?: Record<string, string>;
    executionTimeMs?: number;
  };
}

/**
 * Priority 3 Held Output Context
 */
export type Priority3Context = PlatformScheduleRecommendation[];

/**
 * Full state contract held in local RAM throughout Priority 1 -> 2 -> 3
 */
export interface AiGenerationContextData {
  requestId: string;
  startedAt: number;
  input: {
    base_content: string;
    platforms: AITargetPlatform[];
    language?: AILanguage;
    custom_instructions?: string;
    tone_dna?: ToneDnaInput;
  };
  priority1?: Priority1Context;
  priority2?: Priority2Context;
  priority3?: Priority3Context;
  heldData: Record<string, unknown>;
}
