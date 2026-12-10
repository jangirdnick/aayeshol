import { z } from 'zod';
import type { LanguageModel } from 'ai';
import type { AITargetPlatform, AILanguage, ToneDnaInput } from '../../dto/generate-content.dto.js';

/**
 * Clean core input contract for Priority 1 AuxContextAgent.
 * Strips out unrelated concerns (like media attachments) and focuses on Tone DNA extraction.
 */
export interface AuxAgentInput {
  /** Authenticated user ID for authorized Google Drive Tone DNA retrieval */
  userId?: string;
  /** The core message, raw text, or main idea the user wants to convey */
  base_content: string;
  /** Target social media platforms to extract platform-tailored tone nuances */
  platforms: AITargetPlatform[];
  /** Output language ('english', 'hindi', 'hinglish') */
  language?: AILanguage;
  /** Personal writing rules, negative constraints, or stylistic guidelines */
  custom_instructions?: string;
  /** Tone DNA items (array of post URLs, screenshots, image URLs, or style samples) */
  tone_dna?: ToneDnaInput;
}

/**
 * Structured Output Schema for Priority 1 AuxContextAgent.
 * Delivers deep stylistic guidance and a unified Master Title to Priority 2 agents.
 */
export const AuxOutputSchema = z.object({
  master_title: z
    .string()
    .describe('A concise, punchy overarching topic/title summarizing the core post idea'),
  tone_dna: z
    .object({
      archetype: z
        .string()
        .describe(
          'Voice archetype (e.g., "Pragmatic Tech Lead", "Punchy Storyteller", "Witty Critic")',
        ),
      voice_rules: z
        .array(z.string())
        .describe(
          'Specific stylistic guidelines (e.g., ["No corporate jargon", "Use short line breaks", "High-contrast hooks"])',
        ),
      platform_specific_notes: z
        .object({
          twitter: z
            .string()
            .nullable()
            .describe('Punchy, witty tone notes for X/Twitter (null if not targeted)'),
          linkedin: z
            .string()
            .nullable()
            .describe('Insightful B2B tone notes for LinkedIn (null if not targeted)'),
          instagram: z
            .string()
            .nullable()
            .describe('Visual storytelling tone notes for Instagram (null if not targeted)'),
          youtube: z
            .string()
            .nullable()
            .describe('High-CTR creator tone notes for YouTube (null if not targeted)'),
        })
        .describe(
          'Platform-tailored tone guidelines (e.g., { twitter: "Punchy, witty take", linkedin: "Insightful problem-solution narrative", instagram: null, youtube: null })',
        ),
    })
    .describe('Deep voice fingerprint, stylistic rules, and platform-specific tone notes'),
  core_angles: z
    .array(z.string())
    .describe('Key takeaways or angles identified in the content to guide copywriters'),
});

export type AuxOutput = z.infer<typeof AuxOutputSchema>;

/**
 * Strongly typed model candidate configuration used within the resilient fallback pipeline.
 */
export interface ModelTier {
  readonly id: string;
  readonly name: string;
  readonly provider: 'groq' | 'openrouter' | 'custom';
  readonly model: LanguageModel;
}

/**
 * Type guard to safely identify LanguageModel instances at runtime.
 */
export function isLanguageModel(value: unknown): value is LanguageModel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'specificationVersion' in value &&
    'modelId' in value
  );
}
