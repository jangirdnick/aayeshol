import type { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';

/**
 * Multi-key pools + provider client factories for the AI pipeline.
 *
 * Env collects numbered keys first (`*_1`, `*_2`, `*_3`, …) then the legacy
 * single key, e.g.:
 *   OPENAI_API_KEY_1/2/3 (+ OPENAI_API_KEY)            → OpenRouter pool
 *   GOOGLE_GENERATIVE_AI_API_KEY_1/2/3 (+ legacy key)  → Google pool
 *
 * Pools are process-wide singletons so a rate-limited key stays in cooldown
 * across agents/requests instead of every tier hammering it again. Clients
 * are created per attempt from the pool's current key.
 */

export interface KeyPool {
  readonly keys: readonly string[];
  /** Index of the key `current()` will hand out. */
  readonly currentIndex: number;
  /** Current healthy key, or null when every key is in cooldown. */
  current(): string | null;
  /**
   * Marks the current key rate-limited for `retryAfterMs` and advances to the
   * next healthy key. Returns true when another key is immediately usable.
   */
  markRateLimited(retryAfterMs?: number): boolean;
  size(): number;
}

class KeyPoolImpl implements KeyPool {
  readonly keys: readonly string[];
  currentIndex = 0;
  private readonly cooldownUntil = new Map<string, number>();

  constructor(keys: string[]) {
    this.keys = keys;
  }

  private isCooling(key: string): boolean {
    const until = this.cooldownUntil.get(key);
    return until !== undefined && until > Date.now();
  }

  current(): string | null {
    if (this.keys.length === 0) return null;
    for (let step = 0; step < this.keys.length; step++) {
      const idx = (this.currentIndex + step) % this.keys.length;
      const candidate = this.keys[idx]!;
      if (!this.isCooling(candidate)) {
        this.currentIndex = idx;
        return candidate;
      }
    }
    return null;
  }

  markRateLimited(retryAfterMs = 60_000): boolean {
    const key = this.keys[this.currentIndex];
    if (!key) return false;
    this.cooldownUntil.set(key, Date.now() + Math.max(1_000, retryAfterMs));
    for (let step = 1; step <= this.keys.length; step++) {
      const idx = (this.currentIndex + step) % this.keys.length;
      if (!this.isCooling(this.keys[idx]!)) {
        this.currentIndex = idx;
        return true;
      }
    }
    return false;
  }

  size(): number {
    return this.keys.length;
  }
}

const sharedPools = new Map<string, KeyPool>();

export function getSharedKeyPool(name: string, keys: string[]): KeyPool {
  const existing = sharedPools.get(name);
  if (existing && existing.size() > 0) return existing;
  const created = new KeyPoolImpl(keys);
  sharedPools.set(name, created);
  return created;
}

function collectKeys(
  config: ConfigService,
  numberedNames: string[],
  legacyNames: string[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...numberedNames, ...legacyNames]) {
    const value = (config.get<string>(name) || process.env[name] || '').trim();
    if (value && !seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

const NUMBERED = [1, 2, 3, 4, 5];

export function openRouterKeys(config: ConfigService): string[] {
  return collectKeys(
    config,
    NUMBERED.map((n) => `OPENAI_API_KEY_${n}`),
    ['OPENAI_API_KEY', 'OPENROUTER_API_KEY'],
  );
}

export function googleKeys(config: ConfigService): string[] {
  return collectKeys(
    config,
    NUMBERED.map((n) => `GOOGLE_GENERATIVE_AI_API_KEY_${n}`),
    ['GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_API_KEY'],
  );
}

export function sharedOpenRouterPool(config: ConfigService): KeyPool {
  return getSharedKeyPool('openrouter', openRouterKeys(config));
}

export function sharedGooglePool(config: ConfigService): KeyPool {
  return getSharedKeyPool('google', googleKeys(config));
}

export function isRateLimitError(error: unknown): boolean {
  const errObj = error as {
    statusCode?: unknown;
    status?: unknown;
    cause?: unknown;
    lastError?: unknown;
  } | null;
  const status = errObj?.statusCode ?? errObj?.status;
  if (status === 429) return true;
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (
    /\b429\b|rate[_ ]limit|too many requests|quota exceeded|resource[_ ]exhausted/i.test(message)
  ) {
    return true;
  }
  if (errObj?.cause && errObj.cause !== error && isRateLimitError(errObj.cause)) return true;
  if (errObj?.lastError && errObj.lastError !== error && isRateLimitError(errObj.lastError))
    return true;
  return false;
}

/**
 * Transient failures where trying the next API key (same model) is worthwhile:
 * rate limits, provider 5xx, timeouts, and connection resets. Client aborts
 * are NOT transient (the caller is gone).
 */
export function isTransientModelError(error: unknown): boolean {
  if (isRateLimitError(error)) return true;
  const status =
    (error as { statusCode?: unknown; status?: unknown } | null)?.statusCode ??
    (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 500) return true;
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  const message = error instanceof Error ? error.message : String(error ?? '');
  return (
    /timed? ?out|ECONNRESET|ETIMEDOUT|fetch failed|socket hang up/i.test(message) ||
    // Google "high demand" overloads and wrapped SDK retry exhaustions embed
    // the real status only inside the message text.
    /high demand|overloaded|currently experiencing|try again later|temporarily unavailable|service unavailable/i.test(
      message,
    ) ||
    /\b(500|502|503|504)\b/.test(message)
  );
}

export function retryAfterMsFromError(error: unknown): number {
  const DEFAULT_MS = 60_000;
  const clamp = (ms: number) => Math.min(Math.max(ms, 1_000), 300_000);

  const headers = (error as { responseHeaders?: Record<string, string> } | null)?.responseHeaders;
  const retryAfter = headers?.['retry-after'];
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return clamp(seconds * 1000);
    const at = Date.parse(retryAfter);
    if (!Number.isNaN(at)) return clamp(at - Date.now());
  }

  const message = error instanceof Error ? error.message : String(error ?? '');
  const m =
    /retry[- ]after\s+(\d+(?:\.\d+)?)\s*(ms|msecs?|milliseconds?|s|secs?|seconds?|m|mins?|minutes?)?/i.exec(
      message,
    );
  if (m) {
    const value = Number(m[1]);
    const unit = (m[2] ?? 's').toLowerCase();
    if (unit.startsWith('ms') || unit.startsWith('milli')) return clamp(value);
    if (unit === 'm' || unit.startsWith('min')) return clamp(value * 60_000);
    return clamp(value * 1000);
  }
  return DEFAULT_MS;
}

/** Marks the pool's current key rate-limited; returns true if another key is usable now. */
export function markPoolRateLimited(pool: KeyPool, error: unknown): boolean {
  return pool.markRateLimited(retryAfterMsFromError(error));
}

export function createOpenRouterModel(pool: KeyPool, modelName: string): LanguageModel | null {
  const key = pool.current();
  if (!key) return null;
  // Use .chat() so OpenRouter receives standard /chat/completions instead of OpenAI /responses
  return createOpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey: key }).chat(modelName);
}

export function createGoogleModel(pool: KeyPool, modelName: string): LanguageModel | null {
  const key = pool.current();
  if (!key) return null;
  return createGoogleGenerativeAI({ apiKey: key })(modelName);
}
