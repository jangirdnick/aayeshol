import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import type { PromptContext, GeneratedPlatformPost } from '../../types/ai-content.types.js';
import { buildYoutubePrompt } from '../../prompts/youtube.prompt.js';
import { buildSystemPrompt } from '../../prompts/system.prompt.js';
import { AiContentContextService } from '../../context/ai-context.service.js';
import {
  createPlatformModelTiers,
  runModelCascade,
  type AgentModelTier,
} from './shared/generation-cascade.js';

/**
 * Zod schema enforcing structured YouTube output with hard platform bounds.
 */
export const YoutubeOutputSchema = z.object({
  content: z
    .string()
    .min(100)
    .max(5000)
    .describe(
      'Full YouTube video description: 3 high-CTR title options, 2-line hook above the fold, bulleted key takeaways, realistic chapter timestamps outline, resource links placeholders, and search hashtags at the bottom.',
    ),
});

/**
 * Priority 2: YoutubeAgent — YouTube Titles & Video Description Specialist
 *
 * Cascades Google Gemini (1st, key-rotated) -> OpenRouter SECOND (text) -> OpenRouter FIRST via the shared
 * generation cascade (explicit temperature/limits/timeout, one quality-repair
 * retry per tier), and saves results + telemetry into CLS RAM.
 */
@Injectable()
export class YoutubeAgent {
  private readonly logger = new Logger(YoutubeAgent.name);
  private readonly tiers: ReadonlyArray<AgentModelTier>;

  constructor(
    private readonly configService: ConfigService,
    private readonly contextService: AiContentContextService,
  ) {
    this.tiers = Object.freeze(createPlatformModelTiers(configService));
  }

  /**
   * Generates the YouTube output using structured generation with quality gating.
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
      platform: 'youtube',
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

    this.logger.log(`Generating YouTube [Title: "${context.master_title || 'N/A'}"]`);

    const system = buildSystemPrompt(context);
    const prompt = buildYoutubePrompt(context);
    const startTime = Date.now();

    const activeTiers: ReadonlyArray<AgentModelTier> = customModel
      ? [{ provider: 'custom', name: 'Custom Model', model: customModel }]
      : this.tiers;

    const { object, modelNameUsed, attempts } = await runModelCascade({
      agentLabel: 'YoutubeAgent',
      logger: this.logger,
      tiers: activeTiers,
      schema: YoutubeOutputSchema,
      system,
      prompt,
      temperature: 0.7,
      maxOutputTokens: 1600,
      signal: options?.signal,
      validate: (output) => {
        const len = output.content.trim().length;
        return len < 250
          ? `the description is only ${len} characters (needs titles, hook, takeaways and chapters)`
          : null;
      },
    });

    const elapsed = Date.now() - startTime;
    const cleanContent = object.content.trim();

    const post: GeneratedPlatformPost = {
      platform: 'youtube',
      content: cleanContent,
      character_count: cleanContent.length,
    };

    this.contextService.setPriority2Post('youtube', post);
    this.contextService.holdData('telemetry_youtube', {
      model: modelNameUsed,
      durationMs: elapsed,
      characterCount: cleanContent.length,
      attempts,
    });

    this.logger.log(
      `YouTube generation finished in ${elapsed}ms (${cleanContent.length} chars, ${attempts} attempt(s)) using ${modelNameUsed}`,
    );
    return post;
  }
}
