/**
 * Refusal / degenerate-output detection for AI generation.
 *
 * Free-tier safety-tuned models sometimes answer a generation prompt with a
 * refusal string (e.g. "ERROR 451: I CANNOT FULFILL THIS REQUEST AS IT
 * VIOLATES MY CORE PROTOCOLS.") repeated to fill the output budget. That text
 * is structurally valid (it satisfies the Zod schema and can even pass loose
 * length checks on retry), so without detection it gets saved as the post.
 *
 * Patterns are deliberately narrow (fulfill/comply/request anchored) so
 * legitimate copy like "I can't wait to share…" never matches.
 */

const REFUSAL_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'ERROR 451 refusal', re: /ERROR\s*451\b/i },
  { label: 'cannot-fulfill refusal', re: /cannot fulfill (this|that|the) request/i },
  { label: 'core-protocols refusal', re: /violates? my (core )?(protocols|guidelines|policies)/i },
  {
    label: 'unable-to-comply refusal',
    re: /i (?:cannot|can't|am unable to|won't be able to) (?:fulfill|comply with|process) (?:this|that|the) (?:request|prompt)/i,
  },
  {
    label: 'apology refusal',
    re: /(?:^|\n)\s*(?:sorry|i apologize)[^.\n]{0,80}(?:cannot|can't|am unable to|won't be able to) (?:help|assist|comply|fulfill)/i,
  },
  {
    label: 'ai-model refusal',
    re: /as an ai(?: language)? model,?\s+i (?:cannot|can't|am unable)/i,
  },
  {
    label: 'unable-to-generate refusal',
    re: /(?:unable|not able) to (?:fulfill|comply|generate|create) (?:this|that|the) (?:request|prompt|content generation)/i,
  },
  {
    label: 'content-filter refusal',
    re: /content (?:policy|filter) (?:violation|flagged|blocked)/i,
  },
];

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
}

/**
 * Returns a short human-readable reason when the generated output is a model
 * refusal or a degenerate repeated-line loop; otherwise null.
 */
export function detectRefusalOutput(value: unknown): string | null {
  const texts: string[] = [];
  collectStrings(value, texts);
  if (texts.length === 0) return null;
  const joined = texts.join('\n');

  for (const { label, re } of REFUSAL_PATTERNS) {
    if (re.test(joined)) return label;
  }

  // Degenerate loop: the same substantial line repeated 3+ times (the refusal
  // string above repeated to fill the token budget is the common case, but
  // any repeated-line loop is unpublishable garbage).
  const counts = new Map<string, number>();
  for (const rawLine of joined.split(/\n+/)) {
    const line = rawLine.trim().replace(/\s+/g, ' ');
    if (line.length < 25) continue;
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  for (const count of counts.values()) {
    if (count >= 3) return 'repeated-line loop';
  }

  return null;
}
