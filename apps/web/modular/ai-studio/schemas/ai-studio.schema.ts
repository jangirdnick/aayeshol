import { z } from 'zod';
import { stripHtmlToText } from '@/components/ui/rich-text-editor';
import { driveAttachmentsArraySchema } from '@/modular/drive/schemas/drive.schema';
import {
  AI_TARGET_PLATFORMS,
  AI_LANGUAGES,
  type AITargetPlatform,
  type PlatformPostItem,
  type PlatformPostItemError,
} from '../types';

/**
 * Platform-specific content & multi-post limits enforced by Zod.
 */
export const PLATFORM_POST_RULES: Record<
  AITargetPlatform,
  {
    label: string;
    minChars: number;
    maxChars: number;
    maxPosts: number;
    unitLabel: string;
  }
> = {
  twitter: {
    label: 'X / Twitter',
    minChars: 1,
    maxChars: 280,
    maxPosts: 5,
    unitLabel: 'Tweet',
  },
  linkedin: {
    label: 'LinkedIn',
    minChars: 10,
    maxChars: 3000,
    maxPosts: 5,
    unitLabel: 'Post',
  },
  instagram: {
    label: 'Instagram',
    minChars: 5,
    maxChars: 2200,
    maxPosts: 10,
    unitLabel: 'Caption',
  },
  youtube: {
    label: 'YouTube',
    minChars: 10,
    maxChars: 5000,
    maxPosts: 5,
    unitLabel: 'Description',
  },
};

/**
 * Creates a Zod schema for a single post item tailored to the selected platform.
 */
export function createPlatformPostItemSchema(platform: AITargetPlatform) {
  const rule = PLATFORM_POST_RULES[platform];

  return z.object({
    id: z.string().min(1),
    content: z
      .string()
      .trim()
      .refine((val) => stripHtmlToText(val).length >= rule.minChars, {
        message: `${rule.label} ${rule.unitLabel.toLowerCase()} must be at least ${rule.minChars} character${rule.minChars === 1 ? '' : 's'}.`,
      })
      .refine((val) => stripHtmlToText(val).length <= rule.maxChars, {
        message: `${rule.label} ${rule.unitLabel.toLowerCase()} must not exceed ${rule.maxChars.toLocaleString()} characters.`,
      }),
    mediaUrl: z
      .string()
      .trim()
      .refine((val) => val === '' || /^https?:\/\/.+/i.test(val), {
        message: 'Media URL must start with http:// or https://.',
      })
      .optional(),
    scheduledAt: z
      .string()
      .trim()
      .refine((val) => val === '' || !Number.isNaN(Date.parse(val)), {
        message: 'Please select a valid date and time.',
      })
      .optional(),
  });
}

/**
 * Creates a Zod schema for the array of posts belonging to a specific platform.
 */
export function createPlatformPostsArraySchema(platform: AITargetPlatform) {
  const rule = PLATFORM_POST_RULES[platform];

  return z
    .array(createPlatformPostItemSchema(platform))
    .min(1, `At least 1 ${rule.unitLabel.toLowerCase()} is required for ${rule.label}.`)
    .max(rule.maxPosts, `Maximum ${rule.maxPosts} posts allowed for ${rule.label}.`);
}

/**
 * Validates all post items for a given platform and returns per-item field errors.
 */
export function validatePlatformPosts(
  platform: AITargetPlatform,
  posts: PlatformPostItem[],
): {
  valid: boolean;
  itemErrors: Record<string, PlatformPostItemError>;
  listError?: string;
} {
  const schema = createPlatformPostsArraySchema(platform);
  const result = schema.safeParse(posts);

  if (result.success) {
    return { valid: true, itemErrors: {} };
  }

  const itemErrors: Record<string, PlatformPostItemError> = {};
  let listError: string | undefined;

  for (const issue of result.error.issues) {
    const [indexOrRoot, field] = issue.path;
    if (typeof indexOrRoot === 'number' && posts[indexOrRoot]) {
      const postId = posts[indexOrRoot].id;
      if (!itemErrors[postId]) {
        itemErrors[postId] = {};
      }
      if (field === 'content' && !itemErrors[postId].content) {
        itemErrors[postId].content = issue.message;
      } else if (field === 'mediaUrl' && !itemErrors[postId].mediaUrl) {
        itemErrors[postId].mediaUrl = issue.message;
      } else if (field === 'scheduledAt' && !itemErrors[postId].scheduledAt) {
        itemErrors[postId].scheduledAt = issue.message;
      }
    } else if (!listError) {
      listError = issue.message;
    }
  }

  return { valid: false, itemErrors, listError };
}

/**
 * Zod v4 schema for dynamic Tone DNA inspiration sources.
 * Validates optional reference URLs, screenshot image URLs, and direct sample text.
 */
export const toneDnaInputSchema = z.object({
  reference_urls: z
    .array(z.string().trim().url('Each reference URL must be a valid http/https URL.'))
    .max(5, 'Maximum 5 reference URLs allowed.')
    .optional(),
  screenshot_urls: z
    .array(z.string().trim().url('Each screenshot URL must be a valid http/https URL.'))
    .max(5, 'Maximum 5 screenshot URLs allowed.')
    .optional(),
  drive_file_ids: driveAttachmentsArraySchema.optional(),
  sample_text: z
    .string()
    .trim()
    .max(5000, 'Sample text must not exceed 5000 characters.')
    .optional(),
});

/**
 * Zod v4 schema for AI Studio content generation payload (`POST /api/ai-content/generate`).
 * Validates user inputs on the client before sending expensive LLM pipeline requests.
 */
export const aiGenerationSchema = z.object({
  base_content: z
    .string()
    .trim()
    .max(10000, 'Base content must not exceed 10,000 characters.')
    .optional(),
  platforms: z
    .array(z.enum(AI_TARGET_PLATFORMS))
    .min(1, 'Select at least one target social platform.'),
  language: z.enum(AI_LANGUAGES),
  custom_instructions: z
    .string()
    .trim()
    .min(1, 'Please write prompt / custom instructions before generating.')
    .max(2000, 'Custom instructions must not exceed 2000 characters.'),
  tone_dna: toneDnaInputSchema.optional(),
  media_urls: z
    .array(z.string().trim().url('Each media URL must be a valid URL.'))
    .max(10, 'Maximum 10 media attachments allowed.')
    .optional(),
  drive_file_ids: driveAttachmentsArraySchema.optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export type ToneDnaFormValues = z.infer<typeof toneDnaInputSchema>;
export type AiGenerationFormInput = z.input<typeof aiGenerationSchema>;
export type AiGenerationFormValues = z.infer<typeof aiGenerationSchema>;
