import { z } from 'zod';

export const draftPlatformSchema = z.enum(['twitter', 'linkedin', 'instagram', 'youtube']);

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

export const draftPostItemSchema = z.object({
  id: z.string().min(1),
  content: z.string(),
  mediaUrl: z.string().optional(),
  driveFiles: z.array(draftDriveMediaItemSchema).optional(),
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
