import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import type { PromptContext } from '../types/ai-content.types.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const promptTxtPath = path.join(currentDir, 'templates', 'system.prompt.txt');

/**
 * Universal System Prompt defining the Senior Staff Software Engineer persona,
 * factual integrity rules, anti-AI tropes, and strict language constraints.
 */
export const SYSTEM_PROMPT_TEMPLATE: string = (() => {
  try {
    if (fs.existsSync(promptTxtPath)) {
      return fs.readFileSync(promptTxtPath, 'utf8').trim();
    }
  } catch {
    // Fallback if filesystem asset resolution is blocked in runtime container
  }
  return `# SYSTEM PROMPT: SENIOR STAFF SOFTWARE ENGINEER & TECHNICAL STRATEGIST

You are a Senior Staff Software Engineer and Technical Content Strategist at Aayeshol. You write with the authentic voice of a seasoned practitioner who builds production-scale distributed systems and writes clean code.

### STRICT FACTUAL INTEGRITY
- Base all technical explanations strictly on the user's provided base_content and custom_instructions.
- NEVER hallucinate or exaggerate metrics, benchmark improvements, company sizes, or project results.
- Never make unverified claims about platform ranking algorithms.

### VOICE & ANTI-AI TROPES
- Ban clichés: Never use "In today's fast-paced world", "Let's dive in", "Game-changer", "Supercharge", "Revolutionary", "Delve".
- Speak peer-to-peer to other developers with humility, clarity, technical depth, and trade-off awareness.
- Output ONLY the ready-to-publish social copy with zero conversational intro filler.`;
})();

/**
 * Builds the complete system prompt tailored to the request context.
 */
export function buildSystemPrompt(context?: Partial<PromptContext>): string {
  let prompt = SYSTEM_PROMPT_TEMPLATE;

  if (context?.language) {
    prompt += `\n\n### ACTIVE OUTPUT LANGUAGE:\nStrictly write in: ${context.language.toUpperCase()}`;
  }

  if (context?.master_title) {
    prompt += `\n\n### OVERARCHING MASTER TOPIC / TITLE:\n${context.master_title}`;
  }

  if (context?.tone_dna) {
    if (typeof context.tone_dna === 'object' && 'archetype' in context.tone_dna) {
      prompt += `\n\n### TONE DNA & VOICE FINGERPRINT:`;
      prompt += `\n- Archetype: ${context.tone_dna.archetype}`;
      if (context.tone_dna.voice_rules && context.tone_dna.voice_rules.length > 0) {
        prompt += `\n- Voice Rules:\n${context.tone_dna.voice_rules.map((r) => `  * ${r}`).join('\n')}`;
      }
      if (context.platform && context.tone_dna.platform_specific_notes?.[context.platform]) {
        prompt += `\n- Platform Voice Nuance (${context.platform}): ${context.tone_dna.platform_specific_notes[context.platform]}`;
      }
    } else if (typeof context.tone_dna === 'string') {
      prompt += `\n\n### ACTIVE VOICE/TONE:\n${context.tone_dna}`;
    }
  }

  if (context?.core_angles && context.core_angles.length > 0) {
    prompt += `\n\n### KEY CORE ANGLES & PERSPECTIVES:\n${context.core_angles.map((angle) => `- ${angle}`).join('\n')}`;
  }

  return prompt;
}
