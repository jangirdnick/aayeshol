import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import type { PromptContext } from '../types/ai-content.types.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const promptTxtPath = path.join(currentDir, 'templates', 'youtube.prompt.txt');

/**
 * Raw template string loaded from youtube.prompt.txt with safe fallback.
 */
export const YOUTUBE_PROMPT_TEMPLATE: string = (() => {
  try {
    if (fs.existsSync(promptTxtPath)) {
      return fs.readFileSync(promptTxtPath, 'utf8').trim();
    }
  } catch {
    // Fallback if filesystem asset resolution is blocked in runtime container
  }
  return `# PLATFORM PROMPT: YOUTUBE (HIGH-CTR TITLES & SEO DESCRIPTIONS)

You are generating YouTube title options and video descriptions for a software engineer.
Provide 3 high-CTR title options, a 2-line hook above the fold, key takeaways bullet points, realistic timestamps, resource link placeholders, and search hashtags.`;
})();

/**
 * Builds the complete prompt for YouTube content generation.
 */
export function buildYoutubePrompt(context: PromptContext): string {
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
        : 'Technical Video Creator';

  const promptSections = [
    YOUTUBE_PROMPT_TEMPLATE,
    `\n### EXECUTION CONTEXT:`,
    `- Target Platform: YOUTUBE`,
    `- Active Voice Archetype: ${toneLabel}`,
    `- Output Language: ${language.toUpperCase()}`,
    `- Format: 3 high-CTR title options, 2-line hook, key takeaways, chapter timestamps, and search tags.`,
  ];

  if (master_title) {
    promptSections.push(`- Master Topic / Angle: "${master_title}"`);
  }

  if (media_urls && media_urls.length > 0) {
    promptSections.push(
      `- Attached Media URLs (${media_urls.length} media items): Align title and description with this video footage/asset.`,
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
