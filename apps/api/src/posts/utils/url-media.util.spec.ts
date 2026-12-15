import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { downloadImageFromUrl, guessImageMimeFromUrl, isSocialPageUrl } from './url-media.util.js';

describe('url-media.util', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('detects social post page URLs', () => {
    expect(isSocialPageUrl('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(isSocialPageUrl('https://youtu.be/abc')).toBe(true);
    expect(isSocialPageUrl('https://www.instagram.com/reel/XYZ/')).toBe(true);
    expect(isSocialPageUrl('https://www.linkedin.com/posts/some-post')).toBe(true);
    expect(isSocialPageUrl('https://cdn.example.com/image.png')).toBe(false);
    expect(isSocialPageUrl('not a url')).toBe(false);
  });

  it('guesses image mime types from URL extensions', () => {
    expect(guessImageMimeFromUrl('https://x.com/a.PNG?w=100')).toBe('image/png');
    expect(guessImageMimeFromUrl('https://x.com/a.jpg')).toBe('image/jpeg');
    expect(guessImageMimeFromUrl('https://x.com/a.mp4')).toBeNull();
  });

  it('rejects social page URLs before any network call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      downloadImageFromUrl('https://www.instagram.com/reel/XYZ/'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts octet-stream downloads when the URL has an image extension', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => 'application/octet-stream' },
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      }),
    );

    const out = await downloadImageFromUrl('https://cdn.example.com/pic.png');
    expect(out.mimeType).toBe('image/png');
    expect(out.buffer.byteLength).toBe(3);
  });
});
