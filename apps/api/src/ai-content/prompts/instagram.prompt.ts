import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import type { PromptContext } from '../types/ai-content.types.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const promptTxtPath = path.join(currentDir, 'templates', 'instagram.prompt.txt');

/**
 * Raw template string loaded from instagram.prompt.txt with safe fallback.
 */
export const INSTAGRAM_PROMPT_TEMPLATE: string = (() => {
  try {
    if (fs.existsSync(promptTxtPath)) {
      return fs.readFileSync(promptTxtPath, 'utf8').trim();
    }
  } catch {
    // Fallback if filesystem asset resolution is blocked in runtime container
  }
  return `# PLATFORM PROMPT: INSTAGRAM (VISUAL ENGINEERING & POST CAPTIONS)

You are generating Instagram copy for a software engineer or technical creator.
Hook in first 125 chars before truncation, 2-3 readable paragraph chunks, clear save/share CTA, and 5-10 developer hashtags at the bottom.`;
})();

/**
 * Builds the complete prompt for Instagram content generation.
 */
export function buildInstagramPrompt(context: PromptContext): string {
  const {
    base_content,
    master_title,
    custom_instructions,
    media_urls,
    tone_dna,
    language = 'english',
  } = context;

  const toneLabel =
    typeof tone_dna === 'object' && tone_dna !== null && 'archetype' in tone_dna
      ? tone_dna.archetype
      : typeof tone_dna === 'string'
        ? tone_dna
        : 'Visual Technical Storyteller';

  const promptSections = [
    INSTAGRAM_PROMPT_TEMPLATE,
    `\n### EXECUTION CONTEXT:`,
    `- Target Platform: INSTAGRAM`,
    `- Active Voice Archetype: ${toneLabel}`,
    `- Output Language: ${language.toUpperCase()}`,
    `- Hashtags & Format: First line hook (< 125 chars), 2-3 short paragraph chunks, save/share CTA, followed by 5-10 developer hashtags at the bottom.`,
  ];

  if (master_title) {
    promptSections.push(`- Master Topic / Angle: "${master_title}"`);
  }

  if (media_urls && media_urls.length > 0) {
    promptSections.push(
      `- Attached Media URLs (${media_urls.length} media items): Align the caption directly with the attached visual assets.`,
    );
  }

  if (custom_instructions) {
    promptSections.push(
      `\n### MANDATORY USER CUSTOM INSTRUCTIONS & RULES:\n${custom_instructions}`,
    );
  }

  promptSections.push(`\n### USER BASE CONTENT (RAW INPUT TO TRANSFORM):\n${base_content}`);

  return promptSections.join('\n');
}
