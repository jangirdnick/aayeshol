import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import type { PromptContext } from '../types/ai-content.types.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const promptTxtPath = path.join(currentDir, 'templates', 'x.prompt.txt');

/**
 * Raw template string loaded from x.prompt.txt with safe fallback.
 */
export const X_PROMPT_TEMPLATE: string = (() => {
  try {
    if (fs.existsSync(promptTxtPath)) {
      return fs.readFileSync(promptTxtPath, 'utf8').trim();
    }
  } catch {
    // Fallback if filesystem asset resolution is blocked in runtime container
  }
  return `# PLATFORM PROMPT: X / TWITTER (HIGH SIGNAL & ZERO FLUFF)

You are generating copy for X (Twitter) for software engineers and systems builders.
Strict 280-character limit per tweet. Punchy, high-signal, zero corporate filler.
If content is short, produce 1-2 tweets. If content is comprehensive, produce a cohesive thread (3-5 tweets).`;
})();

/**
 * Builds the complete prompt for X/Twitter content generation.
 */
export function buildXPrompt(context: PromptContext): string {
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
        : 'Punchy Technical Practitioner';

  const promptSections = [
    X_PROMPT_TEMPLATE,
    `\n### EXECUTION CONTEXT:`,
    `- Target Platform: X (TWITTER)`,
    `- Active Voice Archetype: ${toneLabel}`,
    `- Output Language: ${language.toUpperCase()}`,
    `- CRITICAL CONSTRAINT: Every single tweet MUST be strictly under 280 characters. Max 1-2 focused hashtags at the end.`,
  ];

  if (master_title) {
    promptSections.push(`- Master Topic / Thread Angle: "${master_title}"`);
  }

  if (media_urls && media_urls.length > 0) {
    promptSections.push(
      `- Attached Media URLs (${media_urls.length} media items): Write copy that naturally introduces or references the visual/demo.`,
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
