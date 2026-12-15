import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject, type LanguageModel } from 'ai';
import { z } from 'zod';
import type { PromptContext, GeneratedPlatformPost } from '../../types/ai-content.types.js';
import { buildXPrompt } from '../../prompts/x.prompt.js';
import { buildSystemPrompt } from '../../prompts/system.prompt.js';
import { AiContentContextService } from '../../context/ai-context.service.js';

/**
 * Zod schema enforcing structured tweet outputs from the LLM.
 * Strictly guarantees that each tweet in the array does not exceed the 280-character limit.
 */
export const TwitterOutputSchema = z.object({
  tweets: z
    .array(z.string().max(280).describe('Tweet text, strictly under 280 characters'))
    .min(1)
    .describe(
      'Sequential thread tweets. Short base content produces 1-2 tweets. Detailed base content produces 3-5 tweets. Each tweet must strictly be under 280 characters.',
    ),
});

interface AgentModelTier {
  provider: 'google' | 'groq' | 'openrouter' | 'custom';
  name: string;
  model: LanguageModel;
}

/**
 * Priority 2: XAgent — Dedicated X/Twitter Content Specialist
 *
 * Generates viral, high-density X/Twitter threads (or single takes) tailored to platform mechanics.
 * Cascades Google Gemini (1st) -> Groq (2nd) -> OpenRouter OPENAI_SECOUND_AI_MODEL (3rd),
 * and records the final post and telemetry back into CLS RAM for Priority 3 scheduling.
 */
@Injectable()
export class XAgent {
  private readonly logger = new Logger(XAgent.name);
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
   * Generates production-ready X/Twitter threads or single tweets.
   * Pulls Priority 1 context (master_title, tone_dna, core_angles) and frontend input from CLS RAM,
   * cascades Google Gemini -> Groq -> OpenRouter, and persists output to CLS RAM.
   */
  async generate(
    customModel?: LanguageModel,
    customContext?: Partial<PromptContext>,
  ): Promise<GeneratedPlatformPost> {
    const p1 = this.contextService.getPriority1Output();
    const globalInput = this.contextService.getContext()?.input;

    const context: PromptContext = {
      platform: 'twitter',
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
      `Generating X/Twitter content for: "${context.base_content.slice(0, 50)}..." [Title: "${context.master_title || 'N/A'}"]`,
    );

    const system = buildSystemPrompt(context);
    const prompt = buildXPrompt(context);
    const startTime = Date.now();

    const activeTiers: ReadonlyArray<AgentModelTier> = customModel
      ? [{ provider: 'custom', name: 'Custom Model', model: customModel }]
      : this.tiers;

    if (activeTiers.length === 0) {
      throw new Error('No models configured for XAgent.');
    }

    let tweets: string[] = [];
    let modelNameUsed = activeTiers[0].name;

    for (let idx = 0; idx < activeTiers.length; idx++) {
      const tier = activeTiers[idx];
      const isLast = idx === activeTiers.length - 1;
      try {
        const { object } = await generateObject({
          model: tier.model,
          schema: TwitterOutputSchema,
          system,
          prompt,
          ...(tier.provider === 'groq'
            ? { providerOptions: { groq: { reasoningFormat: 'hidden', structuredOutputs: true } } }
            : {}),
        });
        tweets = object.tweets;
        modelNameUsed = tier.name;
        break;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (isLast) {
          throw err;
        }
        const nextTier = activeTiers[idx + 1];
        this.logger.warn(
          `XAgent model (${tier.name}) failed: "${errMsg}". Switching to ${nextTier.name}...`,
        );
      }
    }

    const elapsed = Date.now() - startTime;
    const cleanTweets = tweets.map((t) => t.trim());
    const totalChars = cleanTweets.reduce((acc, t) => acc + t.length, 0);

    const post: GeneratedPlatformPost = {
      platform: 'twitter',
      content: cleanTweets,
      character_count: totalChars,
    };

    this.contextService.setPriority2Post('twitter', post);
    this.contextService.holdData('telemetry_twitter', {
      model: modelNameUsed,
      durationMs: elapsed,
      tweetCount: cleanTweets.length,
      isThread: cleanTweets.length > 1,
    });

    this.logger.log(
      `X/Twitter generation finished in ${elapsed}ms (${cleanTweets.length} tweets) using ${modelNameUsed}`,
    );
    return post;
  }
}
