import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { zodSchema, type LanguageModel } from 'ai';
import { AuxContextAgent } from '../priority-1/aux.agent.js';
import { AuxOutputSchema } from '../priority-1/aux.types.js';
import type { ContentIngestionService } from '@/ai-content/ingestion/content-ingestion.service.js';

describe('Priority 1 — AuxContextAgent & AuxOutputSchema', () => {
  let configService: ConfigService;
  let ingestionService: ContentIngestionService;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        const env: Record<string, string> = {
          OPENAI_API_KEY: 'sk-or-v1-test-openrouter-key-1234567890',
          OPENAI_FIRST_AI_MODEL: 'google/gemma-4-31b-it:free',
          OPENAI_SECOUND_AI_MODEL: 'nvidia/nemotron-3.5-super-vl:free',
          GROQ_API_KEY: 'gsk_test_groq_key_1234567890',
          GROQ_MODEL: 'qwen/qwen3.8-27b',
        };
        return env[key];
      }),
    } as unknown as ConfigService;

    ingestionService = {
      ingestToneDna: vi.fn().mockResolvedValue('Direct, technical builder tone.'),
    } as unknown as ContentIngestionService;
  });

  it('generates strict JSON Schema with all 4 platform_specific_notes keys in required', async () => {
    const jsonSchema = await zodSchema(AuxOutputSchema).jsonSchema;
    const toneDnaProps = (jsonSchema.properties as Record<string, Record<string, unknown>>)
      ?.tone_dna;
    const notesSchema = (toneDnaProps?.properties as Record<string, Record<string, unknown>>)
      ?.platform_specific_notes;

    expect(notesSchema).toBeDefined();
    expect(notesSchema?.additionalProperties).toBe(false);
    expect(notesSchema?.propertyNames).toBeUndefined();
    expect(notesSchema?.required).toEqual(
      expect.arrayContaining(['twitter', 'linkedin', 'instagram', 'youtube']),
    );
    expect((notesSchema?.required as string[]).length).toBe(4);
  });

  it('configures Priority 1 tiers with OpenRouter FIRST model, then Groq, then OpenRouter SECOND (vision) last resort', () => {
    const agent = new AuxContextAgent(configService, ingestionService);
    const tiers = (agent as unknown as { availableTiers: Array<{ id: string; provider: string }> })
      .availableTiers;

    // Mock config has no GOOGLE_GENERATIVE_AI_API_KEY, so the Google tier is skipped.
    expect(tiers.map((t) => t.id)).toEqual([
      'primary-openrouter-first',
      'groq-lpu',
      'fallback-openrouter-second',
    ]);
    expect(tiers.map((t) => t.provider)).toEqual(['openrouter', 'groq', 'openrouter']);
  });

  it('executes custom LanguageModel overload cleanly and returns validated AuxOutput', async () => {
    const agent = new AuxContextAgent(configService, ingestionService);
    const mockOutput = {
      master_title: 'Scaling NestJS Queues with BullMQ',
      tone_dna: {
        archetype: 'Pragmatic Staff Engineer',
        voice_rules: ['Use short sentences', 'State real trade-offs'],
        platform_specific_notes: {
          twitter: 'Punchy 3-tweet breakdown',
          linkedin: 'Problem-solution architecture post',
          instagram: null,
          youtube: null,
        },
      },
      core_angles: ['Retry latency reduction', 'Redis memory trade-offs'],
    };

    const fakeModel = {
      specificationVersion: 'v3',
      provider: 'groq',
      modelId: 'qwen/qwen3.8-27b',
      supportedUrls: {},
      doGenerate: vi.fn().mockResolvedValue({
        content: [{ type: 'text', text: JSON.stringify(mockOutput) }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: {
          inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 50, text: 50, reasoning: 0 },
        },
        warnings: [],
      }),
      doStream: vi.fn(),
    } as unknown as LanguageModel;

    const result = await agent.analyze(fakeModel, {
      base_content: 'We migrated queues to BullMQ.',
      platforms: ['twitter', 'linkedin'],
      language: 'english',
    });

    expect(result.master_title).toBe('Scaling NestJS Queues with BullMQ');
    expect(result.tone_dna.platform_specific_notes.twitter).toBe('Punchy 3-tweet breakdown');
    expect(result.tone_dna.platform_specific_notes.instagram).toBeNull();
  });

  it('extracts failed_generation details while redacting API keys in sanitizeErrorMessage', () => {
    const agent = new AuxContextAgent(configService, ingestionService);
    const sanitize = (
      agent as unknown as { sanitizeErrorMessage: (err: unknown) => string }
    ).sanitizeErrorMessage.bind(agent);

    const groqError = Object.assign(new Error('Failed to generate JSON.'), {
      responseBody: JSON.stringify({
        error: {
          message: 'Failed to generate JSON. Please adjust your prompt.',
          failed_generation: '<think>reasoning...</think> {"master_title": "bad"}',
          keyLeak: 'gsk_secret_key_1234567890123456',
        },
      }),
    });

    const sanitized = sanitize(groqError);
    expect(sanitized).toContain('failed_generation');
    expect(sanitized).toContain('<think>reasoning...</think>');
    expect(sanitized).not.toContain('gsk_secret_key_1234567890123456');
    expect(sanitized).toContain('[REDACTED_GROQ_KEY]');
  });
});
