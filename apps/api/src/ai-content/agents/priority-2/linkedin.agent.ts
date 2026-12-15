import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import type { PromptContext, GeneratedPlatformPost } from '../../types/ai-content.types.js';
import { buildLinkedinPrompt } from '../../prompts/linkedin.prompt.js';
import { buildSystemPrompt } from '../../prompts/system.prompt.js';
import { AiContentContextService } from '../../context/ai-context.service.js';
import {
  createPlatformModelTiers,
  runModelCascade,
  type AgentModelTier,
} from './shared/generation-cascade.js';

/**
 * Zod schema enforcing structured LinkedIn output with hard platform bounds.
 */
export const LinkedInOutputSchema = z.object({
  content: z
    .string()
    .min(100)
    .max(3000)
    .describe(
      'Full LinkedIn post: scroll-stopping hook before the fold, double line breaks between short paragraphs, a concrete insight with honest trade-offs, an open peer discussion CTA, and 3-5 relevant hashtags at the bottom.',
    ),
});

/**
 * Priority 2: LinkedinAgent — LinkedIn B2B Copywriting Specialist
 *
 * Cascades Google Gemini (1st, key-rotated) -> OpenRouter SECOND (text) -> OpenRouter FIRST via the shared
 * generation cascade (explicit temperature/limits/timeout, one quality-repair
 * retry per tier), and saves results + telemetry into CLS RAM.
 */
@Injectable()
export class LinkedinAgent {
  private readonly logger = new Logger(LinkedinAgent.name);
  private readonly tiers: ReadonlyArray<AgentModelTier>;

  constructor(
    private readonly configService: ConfigService,
    private readonly contextService: AiContentContextService,
  ) {
    this.tiers = Object.freeze(createPlatformModelTiers(configService));
  }

  /**
   * Generates the LinkedIn output using structured generation with quality gating.
   * Pulls Priority 1 context from CLS RAM and persists output to CLS RAM.
   *
   * @param customModel Optional injected model (tests/custom runs).
   * @param customContext Optional context overrides.
   * @param options Optional per-call abort signal (client disconnect).
   */
  async generate(
    customModel?: LanguageModel,
    customContext?: Partial<PromptContext>,
    options?: { signal?: AbortSignal },
  ): Promise<GeneratedPlatformPost> {
    const p1 = this.contextService.getPriority1Output();
    const globalInput = this.contextService.getContext()?.input;

    const context: PromptContext = {
      platform: 'linkedin',
      base_content: customContext?.base_content ?? globalInput?.base_content ?? '',
      master_title: customContext?.master_title ?? p1?.master_title,
      tone_dna: customContext?.tone_dna ?? p1?.tone_dna,
      core_angles: customContext?.core_angles ?? p1?.core_angles,
      language: customContext?.language ?? globalInput?.language ?? 'english',
      custom_instructions: customContext?.custom_instructions ?? globalInput?.custom_instructions,
      media_analyses:
        customContext?.media_analyses ??
        this.contextService.getHeldData<string[]>('media_analyses'),
    };

    this.logger.log(`Generating LinkedIn [Title: "${context.master_title || 'N/A'}"]`);

    const system = buildSystemPrompt(context);
    const prompt = buildLinkedinPrompt(context);
    const startTime = Date.now();

    const activeTiers: ReadonlyArray<AgentModelTier> = customModel
      ? [{ provider: 'custom', name: 'Custom Model', model: customModel }]
      : this.tiers;

    const { object, modelNameUsed, attempts } = await runModelCascade({
      agentLabel: 'LinkedinAgent',
      logger: this.logger,
      tiers: activeTiers,
      schema: LinkedInOutputSchema,
      system,
      prompt,
      temperature: 0.7,
      maxOutputTokens: 1400,
      signal: options?.signal,
      validate: (output) => {
        const len = output.content.trim().length;
        return len < 600
          ? `the post is only ${len} characters (target 900-1800)`
          : len > 2200
            ? `the post is ${len} characters (target 900-1800, hard max 2200 for this rewrite)`
            : null;
      },
    });

    const elapsed = Date.now() - startTime;
    const cleanContent = object.content.trim();

    const post: GeneratedPlatformPost = {
      platform: 'linkedin',
      content: cleanContent,
      character_count: cleanContent.length,
    };

    this.contextService.setPriority2Post('linkedin', post);
    this.contextService.holdData('telemetry_linkedin', {
      model: modelNameUsed,
      durationMs: elapsed,
      characterCount: cleanContent.length,
      attempts,
    });

    this.logger.log(
      `LinkedIn generation finished in ${elapsed}ms (${cleanContent.length} chars, ${attempts} attempt(s)) using ${modelNameUsed}`,
    );
    return post;
  }
}
