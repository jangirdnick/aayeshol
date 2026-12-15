import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getSharedKeyPool,
  isRateLimitError,
  retryAfterMsFromError,
} from './model-providers.util.js';

describe('key pools', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rotates to the next key on rate limit and cools down the old one', () => {
    const pool = getSharedKeyPool('test-pool-rotation', ['k1', 'k2', 'k3']);
    expect(pool.current()).toBe('k1');
    expect(pool.markRateLimited(60_000)).toBe(true);
    expect(pool.current()).toBe('k2');
    expect(pool.markRateLimited(60_000)).toBe(true);
    expect(pool.current()).toBe('k3');
    // Last healthy key limited -> no immediate rotation available.
    expect(pool.markRateLimited(60_000)).toBe(false);
    expect(pool.current()).toBeNull();
  });

  it('returns keys to rotation after cooldown expires', () => {
    const pool = getSharedKeyPool('test-pool-cooldown', ['only-key']);
    expect(pool.markRateLimited(1_000)).toBe(false);
    expect(pool.current()).toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 2_000);
    expect(pool.current()).toBe('only-key');
  });

  it('detects rate-limit errors by status and message', () => {
    const withStatus = new Error('boom');
    (withStatus as { statusCode?: number }).statusCode = 429;
    expect(isRateLimitError(withStatus)).toBe(true);
    expect(isRateLimitError(new Error('RESOURCE_EXHAUSTED: quota exceeded'))).toBe(true);
    expect(isRateLimitError(new Error('validation failed'))).toBe(false);
  });

  it('parses retry-after hints with a sane default', () => {
    const headerErr = new Error('slow down');
    (headerErr as { responseHeaders?: Record<string, string> }).responseHeaders = {
      'retry-after': '30',
    };
    expect(retryAfterMsFromError(headerErr)).toBe(30_000);
    expect(retryAfterMsFromError(new Error('retry after 2m'))).toBe(120_000);
    expect(retryAfterMsFromError(new Error('no hint'))).toBe(60_000);
  });
});
