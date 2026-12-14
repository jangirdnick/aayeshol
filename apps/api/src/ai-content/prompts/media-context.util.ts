/**
 * Builds the attached-media analysis section injected into platform prompts.
 *
 * B2 fix: previously the prompt builders only printed the *count* of media
 * items (`Attached Media URLs (2 files): ...`) and discarded the actual
 * vision-analysis descriptions, so copywriters never saw what the media
 * contained. This section carries the real per-item analysis text.
 */
export function buildAttachedMediaSection(mediaAnalyses?: string[]): string {
  const items = (mediaAnalyses ?? []).map((a) => a.trim()).filter(Boolean);
  if (items.length === 0) return '';

  const lines = items.map((analysis, idx) => `[Media ${idx + 1}]: ${analysis}`).join('\n\n');
  return `\n### ATTACHED MEDIA ANALYSIS (actual content of the user's attached media — reference/describe it concretely in the copy, do not invent details beyond it):\n${lines}`;
}
