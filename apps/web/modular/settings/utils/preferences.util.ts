export type WorkspaceAiLanguage = 'english' | 'hindi' | 'hinglish';

export interface WorkspacePreferences {
  defaultTimezone: string;
  defaultLanguage: WorkspaceAiLanguage;
}

const PREFS_KEY_PREFIX = 'aayeshol:settings:prefs:';

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Calcutta';
  } catch {
    return 'Asia/Calcutta';
  }
}

export function getWorkspacePreferences(userId?: string | null): WorkspacePreferences {
  const fallback: WorkspacePreferences = {
    defaultTimezone: getBrowserTimezone(),
    defaultLanguage: 'english',
  };

  if (typeof window === 'undefined' || !userId) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(`${PREFS_KEY_PREFIX}${userId}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      defaultTimezone: parsed.defaultTimezone || fallback.defaultTimezone,
      defaultLanguage:
        parsed.defaultLanguage === 'hindi' ||
        parsed.defaultLanguage === 'hinglish' ||
        parsed.defaultLanguage === 'english'
          ? parsed.defaultLanguage
          : fallback.defaultLanguage,
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspacePreferences(
  userId: string | undefined | null,
  patch: Partial<WorkspacePreferences>,
): WorkspacePreferences {
  const current = getWorkspacePreferences(userId);
  const next: WorkspacePreferences = { ...current, ...patch };
  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(`${PREFS_KEY_PREFIX}${userId}`, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
