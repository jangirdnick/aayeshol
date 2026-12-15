import { describe, expect, it } from 'vitest';
import { detectRefusalOutput } from './refusal.util.js';

describe('detectRefusalOutput', () => {
  it('detects the ERROR 451 repeated refusal seen in production', () => {
    const refusal =
      '⚠️ ERROR 451: I CANNOT FULFILL THIS REQUEST AS IT VIOLATES MY CORE PROTOCOLS.\n'.repeat(7);
    expect(detectRefusalOutput({ post: refusal })).toMatch(/451|cannot-fulfill|core-protocols/);
  });

  it('detects common refusal phrasings nested in structured output', () => {
    expect(
      detectRefusalOutput({ posts: ['Sorry, but I cannot help with this request.'] }),
    ).not.toBeNull();
    expect(
      detectRefusalOutput({ title: 'As an AI language model, I cannot generate this.' }),
    ).not.toBeNull();
  });

  it('detects repeated-line loops even without refusal keywords', () => {
    const loop = Array(4).fill('This line keeps repeating forever and ever.').join('\n');
    expect(detectRefusalOutput({ post: loop })).toBe('repeated-line loop');
  });

  it('does not flag legitimate copy containing casual "I can\'t"', () => {
    const legit =
      "I can't wait to share what we built! After 3 months of work, our new dashboard is live. Here is what changed and why it matters for your workflow.";
    expect(detectRefusalOutput({ post: legit })).toBeNull();
  });

  it('does not flag normal structured output', () => {
    expect(
      detectRefusalOutput({
        master_title: 'Building in Public',
        tone_dna: { archetype: 'Pragmatic Tech Lead', voice_rules: ['Short lines'] },
        core_angles: ['Ship daily'],
      }),
    ).toBeNull();
  });
});
