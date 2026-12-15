import { Injectable, Logger } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { AITargetPlatform, AILanguage, ToneDnaInput } from '../dto/generate-content.dto.js';
import type { AuxOutput } from '../agents/priority-1/aux.types.js';
import type { GeneratedPlatformPost } from '../types/ai-content.types.js';
import {
  AI_CONTENT_CONTEXT_KEY,
  type AiGenerationContextData,
  type Priority1Context,
  type Priority3Context,
} from './ai-context.types.js';

/**
 * AiContentContextService
 *
 * Business logic service managing in-memory request-scoped state (via nestjs-cls AsyncLocalStorage).
 * Bridges data flow across Priority 1, 2, and 3:
 * - Passes forward: Tone DNA & Master Title to Priority 2, thread info to Priority 3
 * - Holds internally: Intermediate telemetry, raw scores, private angles without polluting public API responses
 */
@Injectable()
export class AiContentContextService {
  private readonly logger = new Logger(AiContentContextService.name);

  constructor(private readonly cls: ClsService) {}

  /**
   * Initializes the pipeline state in RAM at the beginning of an HTTP generation request.
   */
  initContext(input: {
    base_content: string;
    platforms: AITargetPlatform[];
    language?: AILanguage;
    custom_instructions?: string;
    tone_dna?: ToneDnaInput;
  }): void {
    const requestId = this.cls.getId() || crypto.randomUUID();
    const initialData: AiGenerationContextData = {
      requestId,
      startedAt: Date.now(),
      input,
      priority2: {
        posts: new Map<AITargetPlatform, GeneratedPlatformPost>(),
      },
      heldData: {},
    };

    this.cls.set(AI_CONTENT_CONTEXT_KEY, initialData);
    this.logger.debug(`[CLS] Pipeline context initialized for request ${requestId}`);
  }

  /**
   * Stores Priority 1 output (Master Title, Tone DNA, angles) into RAM.
   */
  setPriority1Output(
    output: AuxOutput,
    meta?: { modelUsed?: string; executionTimeMs?: number },
  ): void {
    const context = this.getOrThrowContext();
    context.priority1 = {
      master_title: output.master_title,
      tone_dna: output.tone_dna,
      core_angles: output.core_angles,
      meta,
    };
    this.logger.debug(`[CLS] Priority 1 context stored. Title: "${output.master_title}"`);
  }

  /**
   * Retrieves Priority 1 output for Priority 2 agents.
   */
  getPriority1Output(): Priority1Context | undefined {
    return this.getContext()?.priority1;
  }

  /**
   * Stores a generated post from a Priority 2 platform agent into RAM.
   */
  setPriority2Post(platform: AITargetPlatform, post: GeneratedPlatformPost): void {
    const context = this.getOrThrowContext();
    if (!context.priority2) {
      context.priority2 = { posts: new Map() };
    }
    context.priority2.posts.set(platform, post);
    this.logger.debug(`[CLS] Priority 2 post stored for platform: ${platform}`);
  }

  /**
   * Retrieves all generated platform posts from Priority 2.
   */
  getPriority2Posts(): GeneratedPlatformPost[] {
    const context = this.getContext();
    if (!context?.priority2?.posts) {
      return [];
    }
    return Array.from(context.priority2.posts.values());
  }

  /**
   * Stores Priority 3 scheduler output.
   */
  setPriority3Schedule(schedule: Priority3Context): void {
    const context = this.getOrThrowContext();
    context.priority3 = schedule;
    this.logger.debug('[CLS] Priority 3 schedule context stored');
  }

  /**
   * Retrieves Priority 3 scheduler output.
   */
  getPriority3Schedule(): Priority3Context | undefined {
    return this.getContext()?.priority3;
  }

  /**
   * Holds internal intermediate data in RAM (not exposed in public responses).
   */
  holdData<T>(key: string, value: T): void {
    const context = this.getOrThrowContext();
    context.heldData[key] = value;
  }

  /**
   * Retrieves held intermediate data by key.
   */
  getHeldData<T>(key: string): T | undefined {
    const context = this.getContext();
    return context?.heldData?.[key] as T | undefined;
  }

  /**
   * Returns all held internal data.
   */
  getAllHeldData(): Record<string, unknown> {
    return this.getContext()?.heldData || {};
  }

  /**
   * Returns a complete snapshot of the entire generation context.
   */
  getContext(): AiGenerationContextData | undefined {
    return this.cls.get<AiGenerationContextData>(AI_CONTENT_CONTEXT_KEY);
  }

  private getOrThrowContext(): AiGenerationContextData {
    const ctx = this.getContext();
    if (!ctx) {
      const fallbackId = this.cls.getId() || crypto.randomUUID();
      const newCtx: AiGenerationContextData = {
        requestId: fallbackId,
        startedAt: Date.now(),
        input: { base_content: '', platforms: [] },
        priority2: { posts: new Map() },
        heldData: {},
      };
      this.cls.set(AI_CONTENT_CONTEXT_KEY, newCtx);
      return newCtx;
    }
    return ctx;
  }
}
