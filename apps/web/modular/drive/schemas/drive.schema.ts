import { z } from 'zod';
import { DRIVE_FILE_ID_REGEX, DRIVE_MAX_ATTACHMENTS, DRIVE_MEDIA_CATEGORIES } from '../types';

/**
 * Zod v4 schema validating a Google Drive file ID.
 */
export const driveFileIdSchema = z
  .string()
  .trim()
  .regex(DRIVE_FILE_ID_REGEX, 'Invalid Google Drive file ID.');

/**
 * Zod v4 schema validating `GET /api/drive/files` query parameters.
 */
export const listDriveFilesQuerySchema = z.object({
  pageToken: z.string().trim().max(512).optional(),
  pageSize: z.number().int().min(1).max(50).optional().default(24),
  search: z.string().trim().max(120).optional(),
  category: z.enum(DRIVE_MEDIA_CATEGORIES).optional().default('all'),
});

/**
 * Zod v4 schema validating selected Google Drive file IDs attached to an AI workflow.
 */
export const driveAttachmentsArraySchema = z
  .array(driveFileIdSchema)
  .max(DRIVE_MAX_ATTACHMENTS, `Maximum ${DRIVE_MAX_ATTACHMENTS} Drive files allowed.`);

export type ListDriveFilesQueryValues = z.infer<typeof listDriveFilesQuerySchema>;
