import { z } from 'zod';

/**
 * Mirrors the shared `DriveMediaItem` contract. Declared explicitly so drafts are
 * validated at the boundary instead of trusting an `any` payload from the client.
 */
export const draftDriveMediaItemSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  mimeType: z.string(),
  category: z.enum(['image', 'video', 'document']),
  size: z.number().nullable(),
  modifiedTime: z.string().nullable(),
  hasThumbnail: z.boolean(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  durationMillis: z.number().nullable().optional(),
});

export const draftPlatformSchema = z.enum(['twitter', 'linkedin', 'instagram', 'youtube']);

export const draftPostItemSchema = z.object({
  id: z.string().min(1),
  content: z.string(),
  mediaUrl: z.string().optional(),
  driveFiles: z.array(draftDriveMediaItemSchema).optional(),
  scheduledAt: z.string().optional(),
});

/**
 * Tone DNA input schema for validation.
 */
export const toneDnaInputSchema = z.object({
  reference_urls: z.array(z.string().url()).max(5).optional(),
  screenshot_urls: z.array(z.string().url()).max(5).optional(),
  drive_file_ids: z.array(z.string().min(1)).max(10).optional(),
  sample_text: z.string().max(5000).optional(),
});

/**
 * AI Studio context schema for draft persistence.
 * Mirrors the shared `AiStudioContext` type.
 */
export const aiStudioContextSchema = z.object({
  custom_instructions: z.string(),
  tone_dna: toneDnaInputSchema,
  language: z.enum(['english', 'hindi', 'hinglish']),
  master_title: z.string().nullable(),
  platform_schedules: z.record(z.string(), z.unknown()).optional(),
  selected_platforms: z.array(z.enum(['twitter', 'linkedin', 'instagram', 'youtube'])),
  media_analyses: z.array(z.string()).optional(),
  tone_dna_drive_files: z.array(draftDriveMediaItemSchema).optional(),
});

export const createDraftSchema = z.object({
  title: z.string().max(160).optional(),
  platforms: z
    .array(z.enum(['twitter', 'linkedin', 'instagram', 'youtube']))
    .min(1, 'Select at least one platform to save a draft.'),
  posts: z.record(
    z.enum(['twitter', 'linkedin', 'instagram', 'youtube']),
    z.array(draftPostItemSchema).optional(),
  ),
  ai_studio_context: aiStudioContextSchema.optional(),
});

export const updateDraftSchema = z.object({
  title: z.string().max(160).optional(),
  platforms: z
    .array(z.enum(['twitter', 'linkedin', 'instagram', 'youtube']))
    .min(1)
    .optional(),
  posts: z
    .record(
      z.enum(['twitter', 'linkedin', 'instagram', 'youtube']),
      z.array(draftPostItemSchema).optional(),
    )
    .optional(),
  ai_studio_context: aiStudioContextSchema.optional(),
});
