import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import type { PromptContext } from '../types/ai-content.types.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const promptTxtPath = path.join(currentDir, 'templates', 'linkedin.prompt.txt');

/**
 * Raw template string loaded from linkedin.prompt.txt with safe fallback.
 */
export const LINKEDIN_PROMPT_TEMPLATE: string = (() => {
  try {
    if (fs.existsSync(promptTxtPath)) {
      return fs.readFileSync(promptTxtPath, 'utf8').trim();
    }
  } catch {
    // Fallback if filesystem asset resolution is blocked in runtime container
  }
  return `# PLATFORM PROMPT: LINKEDIN (PROFESSIONAL ENGINEERING INSIGHTS)

You are generating a LinkedIn post for a seasoned software engineer or tech lead.
Deliver high-signal technical value with a compelling hook before the fold, double line breaks between paragraphs, real engineering trade-offs, and an open-ended technical inquiry at the end. Keep length between 900 and 1800 characters.`;
})();

/**
 * Builds the complete prompt for LinkedIn content generation.
 */
export function buildLinkedinPrompt(context: PromptContext): string {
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
        : 'Pragmatic Engineering Leader';

  const promptSections = [
    LINKEDIN_PROMPT_TEMPLATE,
    `\n### EXECUTION CONTEXT:`,
    `- Target Platform: LINKEDIN`,
    `- Active Voice Archetype: ${toneLabel}`,
    `- Output Language: ${language.toUpperCase()}`,
    `- Format: Complete long-form post with line breaks and 3-5 technical hashtags at the bottom`,
  ];

  if (master_title) {
    promptSections.push(`- Master Topic / Angle: "${master_title}"`);
  }

  if (media_urls && media_urls.length > 0) {
    promptSections.push(
      `- Attached Media URLs (${media_urls.length} files): Reference or complement these visuals where appropriate.`,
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
