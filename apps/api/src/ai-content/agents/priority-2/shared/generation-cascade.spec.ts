import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { generateObject, generateText } from 'ai';
import { runModelCascade, type AgentModelTier } from './generation-cascade.js';

vi.mock('ai', () => ({
  generateObject: vi.fn(),
  generateText: vi.fn(),
}));

const schema = z.object({ post: z.string() });
const REFUSAL = '⚠️ ERROR 451: I CANNOT FULFILL THIS REQUEST AS IT VIOLATES MY CORE PROTOCOLS.';

function tier(name: string, opts?: { onRateLimit?: (error: unknown) => boolean }): AgentModelTier {
  return { provider: 'google', name, model: {} as never, onRateLimit: opts?.onRateLimit };
}

function rateLimitError(): Error {
  const err = new Error('429 rate limit exceeded');
  (err as { statusCode?: number }).statusCode = 429;
  return err;
}

function baseOptions(tiers: AgentModelTier[]) {
  return {
    agentLabel: 'LinkedinAgent',
    logger: new Logger('test'),
    tiers,
    schema,
    system: 'sys',
    prompt: 'write a post',
    temperature: 0.7,
    maxOutputTokens: 1000,
  };
}

describe('runModelCascade refusal firewall', () => {
  beforeEach(() => {
    vi.mocked(generateObject).mockReset();
    vi.mocked(generateText).mockReset();
  });

  it('escalates to the next tier on refusal without same-tier retry', async () => {
    vi.mocked(generateObject)
      .mockResolvedValueOnce({ object: { post: REFUSAL } } as never)
      .mockResolvedValueOnce({ object: { post: 'A real LinkedIn post about shipping.' } } as never);

    const result = await runModelCascade(baseOptions([tier('m1'), tier('m2')]));

    expect(result.modelNameUsed).toBe('m2');
    expect(result.object.post).toContain('real LinkedIn post');
    // Exactly 2 calls: refusal tier is not retried with a correction prompt.
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  it('throws instead of returning a refusal when every tier refuses', async () => {
    vi.mocked(generateObject).mockResolvedValue({ object: { post: REFUSAL } } as never);

    await expect(runModelCascade(baseOptions([tier('m1'), tier('m2')]))).rejects.toThrow(
      /refused this generation/,
    );
    // One attempt per tier — refusal never burns same-tier quality retries.
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  it('still quality-retries same tier for non-refusal violations', async () => {
    vi.mocked(generateObject)
      .mockResolvedValueOnce({ object: { post: 'short' } } as never)
      .mockResolvedValueOnce({
        object: { post: 'now long enough LinkedIn post content here' },
      } as never);

    const result = await runModelCascade({
      ...baseOptions([tier('m1')]),
      validate: (o) => (o.post.length < 20 ? 'too short' : null),
    });

    expect(result.modelNameUsed).toBe('m1');
    expect(generateObject).toHaveBeenCalledTimes(2);
  });
  it('rotates to the next API key on rate limit and retries the same model', async () => {
    const onRateLimit = vi.fn().mockReturnValueOnce(true);
    vi.mocked(generateObject)
      .mockRejectedValueOnce(rateLimitError())
      .mockResolvedValueOnce({ object: { post: 'Recovered after key switch.' } } as never);

    const result = await runModelCascade(baseOptions([tier('gemini', { onRateLimit })]));

    expect(result.modelNameUsed).toBe('gemini');
    expect(onRateLimit).toHaveBeenCalledTimes(1);
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  it('escalates to the next tier when every key is rate-limited', async () => {
    const onRateLimit = vi.fn().mockReturnValue(false);
    vi.mocked(generateObject)
      .mockRejectedValueOnce(rateLimitError())
      .mockResolvedValueOnce({ object: { post: 'OpenRouter fallback post content.' } } as never);

    const result = await runModelCascade(
      baseOptions([tier('gemini', { onRateLimit }), tier('openrouter-text')]),
    );

    expect(result.modelNameUsed).toBe('openrouter-text');
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  it('falls back to raw-JSON text mode on the same tier when structured output is unsupported', async () => {
    const noObject = new Error('No object generated: the model did not return a response.');
    noObject.name = 'AI_NoObjectGeneratedError';
    vi.mocked(generateObject).mockRejectedValueOnce(noObject);
    vi.mocked(generateText).mockResolvedValueOnce({
      text: 'Here is the post: {"post": "Recovered via text mode JSON output."}',
    } as never);

    const result = await runModelCascade(baseOptions([tier('openrouter-text')]));

    expect(result.modelNameUsed).toBe('openrouter-text');
    expect(result.object.post).toContain('Recovered via text mode');
    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(generateText).toHaveBeenCalledTimes(1);
  });
  it('rotates the API key when Gemini reports high demand (transient overload)', async () => {
    const onRateLimit = vi.fn().mockReturnValue(true);
    const overloaded = new Error(
      'Failed after 3 attempts. Last error: AI_APICallError: This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.',
    );
    vi.mocked(generateObject)
      .mockRejectedValueOnce(overloaded)
      .mockResolvedValueOnce({ object: { post: 'Recovered on the next Gemini key.' } } as never);

    const result = await runModelCascade(baseOptions([tier('gemini', { onRateLimit })]));

    expect(result.modelNameUsed).toBe('gemini');
    expect(onRateLimit).toHaveBeenCalledTimes(1);
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  it('wraps plain-text model output when no JSON is returned at all', async () => {
    const noObject = new Error('No object generated: the model did not return a response.');
    noObject.name = 'AI_NoObjectGeneratedError';
    vi.mocked(generateObject).mockRejectedValueOnce(noObject);
    vi.mocked(generateText).mockResolvedValueOnce({
      text: 'This is a full LinkedIn post written as plain text without any JSON wrapping whatsoever, long enough to be real content.',
    } as never);

    const result = await runModelCascade(baseOptions([tier('openrouter-text')]));

    expect(result.object.post).toContain('plain text without any JSON');
    expect(result.modelNameUsed).toBe('openrouter-text');
  });

  it('remaps wrong-key JSON ({"content": ...}) onto the schema field', async () => {
    const noObject = new Error('No object generated: the model did not return a response.');
    noObject.name = 'AI_NoObjectGeneratedError';
    vi.mocked(generateObject).mockRejectedValueOnce(noObject);
    vi.mocked(generateText).mockResolvedValueOnce({
      text: '{"content": "Remapped post content from the wrong key name."}',
    } as never);

    const result = await runModelCascade(baseOptions([tier('openrouter-text')]));

    expect(result.object.post).toBe('Remapped post content from the wrong key name.');
  });
});
