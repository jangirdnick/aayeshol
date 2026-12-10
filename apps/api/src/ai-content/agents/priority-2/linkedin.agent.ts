import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject, type LanguageModel } from 'ai';
import { z } from 'zod';
import type { PromptContext, GeneratedPlatformPost } from '../../types/ai-content.types.js';
import { buildLinkedinPrompt } from '../../prompts/linkedin.prompt.js';
import { buildSystemPrompt } from '../../prompts/system.prompt.js';
import { AiContentContextService } from '../../context/ai-context.service.js';

/**
 * Zod schema enforcing structured LinkedIn post generation.
 * Generates an authoritative post format with clear whitespace, hook, and discussion CTA.
 */
export const LinkedInOutputSchema = z.object({
  content: z
    .string()
    .describe(
      'Full LinkedIn post: scroll-stopping hook before the fold, double line breaks between short paragraphs, real-world architecture trade-offs, peer discussion CTA, and 3-5 technical hashtags at the bottom.',
    ),
});

interface AgentModelTier {
  provider: 'google' | 'groq' | 'openrouter' | 'custom';
  name: string;
  model: LanguageModel;
}

/**
 * Priority 2: LinkedinAgent — Dedicated LinkedIn B2B Copywriting Specialist
 *
 * Cascades Google Gemini (1st) -> Groq (2nd) -> OpenRouter OPENAI_SECOUND_AI_MODEL (3rd),
 * and saves results and telemetry into CLS RAM for Priority 3 scheduling.
 */
@Injectable()
export class LinkedinAgent {
  private readonly logger = new Logger(LinkedinAgent.name);
  private readonly tiers: ReadonlyArray<AgentModelTier>;

  constructor(
    private readonly configService: ConfigService,
    private readonly contextService: AiContentContextService,
  ) {
    const candidates: AgentModelTier[] = [];

    // 1. Primary Model: Google AI Studio
    const googleApiKey =
      this.configService.get<string>('GOOGLE_GENERATIVE_AI_API_KEY') ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const googleModelName =
      this.configService.get<string>('GOOGLE_AI_MODEL') ||
      process.env.GOOGLE_AI_MODEL ||
      'gemini-3.5-flash-lite';

    if (googleApiKey) {
      const google = createGoogleGenerativeAI({ apiKey: googleApiKey });
      candidates.push({
        provider: 'google',
        name: googleModelName,
        model: google(googleModelName),
      });
    }

    // 2. Secondary Model: Groq
    const groqApiKey = this.configService.get<string>('GROQ_API_KEY') || process.env.GROQ_API_KEY;
    const groqModelName =
      this.configService.get<string>('GROQ_MODEL') || process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';

    if (groqApiKey) {
      const groq = createGroq({ apiKey: groqApiKey });
      candidates.push({ provider: 'groq', name: groqModelName, model: groq(groqModelName) });
    }

    // 3. Third Model: OpenRouter (OPENAI_SECOUND_AI_MODEL)
    const openrouterApiKey =
      this.configService.get<string>('OPENAI_API_KEY') ||
      this.configService.get<string>('OPENROUTER_API_KEY') ||
      process.env.OPENAI_API_KEY;
    const openrouterModelName =
      this.configService.get<string>('OPENAI_SECOUND_AI_MODEL') ||
      process.env.OPENAI_SECOUND_AI_MODEL ||
      'nvidia/nemotron-3.5-super-vl:free';

    if (openrouterApiKey) {
      const openrouter = createOpenAI({
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: openrouterApiKey,
      });
      candidates.push({
        provider: 'openrouter',
        name: openrouterModelName,
        model: openrouter(openrouterModelName),
      });
    }

    this.tiers = Object.freeze(candidates);
  }

  /**
   * Generates production-ready LinkedIn technical posts using generateObject.
   * Pulls Priority 1 context from CLS RAM, cascades Gemini -> Groq -> OpenRouter,
   * and persists output to CLS RAM.
   */
  async generate(
    customModel?: LanguageModel,
    customContext?: Partial<PromptContext>,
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
      media_urls:
        customContext?.media_urls ?? this.contextService.getHeldData<string[]>('media_analyses'),
    };

    this.logger.log(
      `Generating LinkedIn content for: "${context.base_content.slice(0, 50)}..." [Title: "${context.master_title || 'N/A'}"]`,
    );

    const system = buildSystemPrompt(context);
    const prompt = buildLinkedinPrompt(context);
    const startTime = Date.now();

    const activeTiers: ReadonlyArray<AgentModelTier> = customModel
      ? [{ provider: 'custom', name: 'Custom Model', model: customModel }]
      : this.tiers;

    if (activeTiers.length === 0) {
      throw new Error('No models configured for LinkedinAgent.');
    }

    let content = '';
    let modelNameUsed = activeTiers[0].name;

    for (let idx = 0; idx < activeTiers.length; idx++) {
      const tier = activeTiers[idx];
      const isLast = idx === activeTiers.length - 1;
      try {
        const { object } = await generateObject({
          model: tier.model,
          schema: LinkedInOutputSchema,
          system,
          prompt,
          ...(tier.provider === 'groq'
            ? { providerOptions: { groq: { reasoningFormat: 'hidden', structuredOutputs: true } } }
            : {}),
        });
        content = object.content;
        modelNameUsed = tier.name;
        break;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (isLast) {
          throw err;
        }
        const nextTier = activeTiers[idx + 1];
        this.logger.warn(
          `LinkedinAgent model (${tier.name}) failed: "${errMsg}". Switching to ${nextTier.name}...`,
        );
      }
    }

    const elapsed = Date.now() - startTime;
    const cleanContent = content.trim();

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
    });

    this.logger.log(
      `LinkedIn generation finished in ${elapsed}ms (${cleanContent.length} chars) using ${modelNameUsed}`,
    );
    return post;
  }
}
