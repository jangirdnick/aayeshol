import type { DriveMediaItem } from '@/modular/drive';
import type { ToneDnaInput } from '../types';

export interface ToneDnaPreset {
  id: string;
  name: string;
  toneDna: ToneDnaInput;
  driveFiles: DriveMediaItem[];
  savedAt: number;
}

export const MAX_TONE_PRESETS = 5;
const KEY_PREFIX = 'aayeshol:ai-studio:tone-presets:';

function key(userId: string): string {
  return `${KEY_PREFIX}${userId}`;
}

export function listTonePresets(userId?: string | null): ToneDnaPreset[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(key(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ToneDnaPreset[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_TONE_PRESETS) : [];
  } catch {
    return [];
  }
}

export function saveTonePreset(
  userId: string,
  name: string,
  toneDna: ToneDnaInput,
  driveFiles: DriveMediaItem[],
): ToneDnaPreset[] {
  const presets = listTonePresets(userId).filter(
    (p) => p.name.toLowerCase() !== name.toLowerCase(),
  );
  presets.unshift({
    id: `${Date.now()}`,
    name: name.trim().slice(0, 40),
    toneDna,
    driveFiles,
    savedAt: Date.now(),
  });
  const trimmed = presets.slice(0, MAX_TONE_PRESETS);
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(trimmed));
  } catch {
    // storage full/blocked — presets are a convenience, never block the studio
  }
  return trimmed;
}

export function deleteTonePreset(userId: string, presetId: string): ToneDnaPreset[] {
  const presets = listTonePresets(userId).filter((p) => p.id !== presetId);
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(presets));
  } catch {
    // storage full/blocked — deletion still applies to the in-memory list
  }
  return presets;
}
