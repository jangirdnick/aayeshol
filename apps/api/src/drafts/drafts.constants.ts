import type { AITargetPlatform } from '@aayeshol/types';
import { Platform } from '../generated/prisma/enums.js';

export const AI_PLATFORM_TO_PRISMA: Readonly<Record<AITargetPlatform, Platform>> = {
  twitter: Platform.X_TWITTER,
  linkedin: Platform.LINKEDIN,
  instagram: Platform.INSTAGRAM,
  youtube: Platform.YOUTUBE,
};

export const PRISMA_TO_AI_PLATFORM: Readonly<Partial<Record<Platform, AITargetPlatform>>> = {
  [Platform.X_TWITTER]: 'twitter',
  [Platform.LINKEDIN]: 'linkedin',
  [Platform.INSTAGRAM]: 'instagram',
  [Platform.YOUTUBE]: 'youtube',
};

export const VALID_AI_PLATFORMS: readonly AITargetPlatform[] = [
  'twitter',
  'linkedin',
  'instagram',
  'youtube',
];
