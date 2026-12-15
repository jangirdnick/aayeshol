import { z } from 'zod';
import { AI_TARGET_PLATFORMS } from '@/modular/ai-studio/types';

export const publishPostItemSchema = z.object({
  id: z.string().optional(),
  content: z.string(),
  title: z.string().max(160).optional(),
  mediaUrl: z.string().optional(),
  driveFileIds: z.array(z.string()).max(10).optional(),
  scheduledAt: z.string().optional(),
});

export const publishPostsSchema = z.object({
  title: z.string().max(160).optional(),
  timezone: z.string().max(100).optional(),
  platforms: z
    .array(z.enum(AI_TARGET_PLATFORMS))
    .min(1, 'Select at least one connected platform to publish.'),
  posts: z.record(z.enum(AI_TARGET_PLATFORMS), z.array(publishPostItemSchema).optional()),
});
