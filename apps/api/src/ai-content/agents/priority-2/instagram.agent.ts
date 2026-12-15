import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import type { PromptContext, GeneratedPlatformPost } from '../../types/ai-content.types.js';
import { buildInstagramPrompt } from '../../prompts/instagram.prompt.js';
import { buildSystemPrompt } from '../../prompts/system.prompt.js';
import { AiContentContextService } from '../../context/ai-context.service.js';
import {
  createPlatformModelTiers,
  runModelCascade,
  type AgentModelTier,
} from './shared/generation-cascade.js';

/**
 * Zod schema enforcing structured Instagram output with hard platform bounds.
 */
export const InstagramOutputSchema = z.object({
  content: z
    .string()
    .min(50)
    .max(2200)
    .describe(
      'Complete Instagram caption: curiosity hook in first 125 characters before cutoff, 2-3 short digestible paragraphs, explicit save/share CTA, and 5-10 targeted hashtags at the bottom.',
    ),
});

/**
 * Priority 2: InstagramAgent — Instagram Caption & Carousel Specialist
 *
 * Cascades Google Gemini (1st, key-rotated) -> OpenRouter SECOND (text) -> OpenRouter FIRST via the shared
 * generation cascade (explicit temperature/limits/timeout, one quality-repair
 * retry per tier), and saves results + telemetry into CLS RAM.
 */
@Injectable()
export class InstagramAgent {
  private readonly logger = new Logger(InstagramAgent.name);
  private readonly tiers: ReadonlyArray<AgentModelTier>;

  constructor(
    private readonly configService: ConfigService,
    private readonly contextService: AiContentContextService,
  ) {
    this.tiers = Object.freeze(createPlatformModelTiers(configService));
  }

  /**
   * Generates the Instagram output using structured generation with quality gating.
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
      platform: 'instagram',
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

    this.logger.log(`Generating Instagram [Title: "${context.master_title || 'N/A'}"]`);

    const system = buildSystemPrompt(context);
    const prompt = buildInstagramPrompt(context);
    const startTime = Date.now();

    const activeTiers: ReadonlyArray<AgentModelTier> = customModel
      ? [{ provider: 'custom', name: 'Custom Model', model: customModel }]
      : this.tiers;

    const { object, modelNameUsed, attempts } = await runModelCascade({
      agentLabel: 'InstagramAgent',
      logger: this.logger,
      tiers: activeTiers,
      schema: InstagramOutputSchema,
      system,
      prompt,
      temperature: 0.8,
      maxOutputTokens: 1000,
      signal: options?.signal,
      validate: (output) => {
        const text = output.content.trim();
        if (text.length < 150)
          return `the caption is only ${text.length} characters (needs a hook, body and CTA)`;
        const firstLine = text.split('\n')[0] ?? '';
        return firstLine.length > 160
          ? `the opening hook line is ${firstLine.length} characters (must hook within ~125 characters)`
          : null;
      },
    });

    const elapsed = Date.now() - startTime;
    const cleanContent = object.content.trim();

    const post: GeneratedPlatformPost = {
      platform: 'instagram',
      content: cleanContent,
      character_count: cleanContent.length,
    };

    this.contextService.setPriority2Post('instagram', post);
    this.contextService.holdData('telemetry_instagram', {
      model: modelNameUsed,
      durationMs: elapsed,
      characterCount: cleanContent.length,
      attempts,
    });

    this.logger.log(
      `Instagram generation finished in ${elapsed}ms (${cleanContent.length} chars, ${attempts} attempt(s)) using ${modelNameUsed}`,
    );
    return post;
  }
}
