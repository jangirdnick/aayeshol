import type { AITargetPlatform } from '@aayeshol/types';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import type { CalendarPostStatus } from '../types';

export const STATUS_META: Record<
  CalendarPostStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  DRAFT: {
    label: 'Draft',
    dotClass: 'bg-zinc-400',
    badgeClass: 'border-zinc-500/40 bg-zinc-500/15 text-zinc-300',
  },
  SCHEDULED: {
    label: 'Scheduled',
    dotClass: 'bg-blue-400',
    badgeClass: 'border-blue-500/40 bg-blue-500/15 text-blue-300',
  },
  PUBLISHING: {
    label: 'Publishing',
    dotClass: 'bg-amber-400',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  PUBLISHED: {
    label: 'Published',
    dotClass: 'bg-emerald-400',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  FAILED: {
    label: 'Failed',
    dotClass: 'bg-destructive',
    badgeClass: 'border-destructive/50 bg-destructive/15 text-destructive',
  },
};

export const AI_PLATFORM_TO_BRAND: Record<AITargetPlatform, SupportedPlatformId> = {
  twitter: 'X_TWITTER',
  linkedin: 'LINKEDIN',
  instagram: 'INSTAGRAM',
  youtube: 'YOUTUBE',
};

export const AI_PLATFORM_LABELS: Record<AITargetPlatform, string> = {
  twitter: 'X / Twitter',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  youtube: 'YouTube',
};

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateHeading(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Deterministic YYYY-MM-DD key for a date in a timezone, built from
 * formatToParts (locale string formats like en-CA are not guaranteed ISO
 * order in every runtime, which previously corrupted calendar keys).
 */
export function formatDateKeyInTimezone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '0000';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}
