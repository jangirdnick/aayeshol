import { z } from 'zod';

export const calendarPostStatusSchema = z.enum([
  'DRAFT',
  'SCHEDULED',
  'PUBLISHING',
  'PUBLISHED',
  'FAILED',
]);

export const calendarOverviewQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM')
    .optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const calendarPlatformSchema = z.enum(['twitter', 'linkedin', 'instagram', 'youtube']);
export const calendarSortSchema = z.enum(['asc', 'desc']);

export const calendarDayQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Date must be YYYY-MM-DD'),
  timezone: z.string().trim().min(1).max(100).optional(),
  status: calendarPostStatusSchema.optional(),
  platform: calendarPlatformSchema.optional(),
  sort: calendarSortSchema.optional(),
  search: z.string().trim().max(100).optional(),
  cursor: z.string().max(32).optional(),
  limit: z.number().int().min(1).max(50).optional().default(15),
});

export type CalendarOverviewQueryInput = z.infer<typeof calendarOverviewQuerySchema>;
export type CalendarDayQueryInput = z.infer<typeof calendarDayQuerySchema>;
