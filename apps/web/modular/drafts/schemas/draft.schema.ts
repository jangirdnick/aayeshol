import { z } from 'zod';

export const draftPlatformSchema = z.enum(['twitter', 'linkedin', 'instagram', 'youtube']);

export const draftPostItemSchema = z.object({
  id: z.string().min(1),
  content: z.string(),
  mediaUrl: z.string().optional(),
  driveFiles: z.array(z.any()).optional(),
  scheduledAt: z.string().optional(),
});

export const createDraftSchema = z.object({
  title: z.string().max(160).optional(),
  platforms: z.array(draftPlatformSchema).min(1, 'Select at least one platform to save a draft.'),
  posts: z.record(draftPlatformSchema, z.array(draftPostItemSchema).optional()),
});

export const updateDraftSchema = z.object({
  title: z.string().max(160).optional(),
  platforms: z.array(draftPlatformSchema).min(1).optional(),
  posts: z.record(draftPlatformSchema, z.array(draftPostItemSchema).optional()).optional(),
});
