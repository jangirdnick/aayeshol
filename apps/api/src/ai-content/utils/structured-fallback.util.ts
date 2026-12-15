import { generateText, type LanguageModel } from 'ai';
import type { z } from 'zod';

/**
 * Structured-output text fallback.
 *
 * Some OpenRouter free models (vision/text) do not emit tool calls, so
 * `generateObject` fails with NoObjectGeneratedError even though the model
 * happily returns raw JSON as text. This helper re-asks the SAME model in
 * plain-text mode, extracts the first JSON object, and validates it against
 * the Zod schema — turning a dead tier into a working one without switching
 * models or keys.
 */

export function isNoObjectGeneratedError(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  if (typeof name === 'string' && name.includes('NoObjectGenerated')) return true;
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /no object generated/i.test(message);
}

/** Extracts and parses the first JSON object found in model text output. */
export function extractJsonObject(text: string): unknown | null {
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, '$1')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function generateObjectViaText<T extends z.ZodTypeAny>(
  model: LanguageModel,
  schema: T,
  system: string,
  prompt: string,
  options: {
    temperature: number;
    maxOutputTokens: number;
    signal?: AbortSignal;
  },
): Promise<z.infer<T>> {
  const { text, reasoningText } = await generateText({
    model,
    system: `${system}

CRITICAL OUTPUT RULES:
- Respond with ONLY a single valid raw JSON object matching the required schema.
- Do NOT include markdown code fences, <think> tags, or any conversational text before or after the JSON.`,
    prompt,
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens,
    maxRetries: 0,
    ...(options.signal ? { abortSignal: options.signal } : {}),
  });

  const parsed =
    extractJsonObject(text) ??
    extractBalancedJsonObject(text) ??
    (reasoningText
      ? (extractJsonObject(reasoningText) ?? extractBalancedJsonObject(reasoningText))
      : null);

  if (parsed !== null) {
    const validated = schema.safeParse(parsed);
    if (validated.success) return validated.data;

    // Wrong-key recovery: free models often return the right content under a
    // different key ({"content": "..."} instead of {"post": "..."}). If the
    // schema can be satisfied by a single string field, remap onto it.
    const remapped = remapSingleStringField(schema, parsed);
    if (remapped) return remapped;

    throw new Error(`Text fallback JSON failed schema validation: ${validated.error.message}`);
  }

  // No JSON at all: the model answered with the plain post text. For
  // single-required-string-field schemas (the P2 post envelopes) that text
  // IS the content — wrap it instead of discarding a good generation.
  const wrapped = wrapPlainText(schema, text.trim());
  if (wrapped) return wrapped;

  throw new Error('Text fallback returned no parseable JSON object.');
}

/** Finds the first balanced {...} substring (string/escape aware) and parses it. */
function extractBalancedJsonObject(text: string): unknown | null {
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, '$1');
  const start = cleaned.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(cleaned.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function schemaKeys(schema: z.ZodTypeAny): string[] {
  const shape = (schema as { shape?: Record<string, unknown> }).shape;
  return shape ? Object.keys(shape) : [];
}

function firstPlausibleStringValue(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  const preferred = [
    'content',
    'post',
    'text',
    'body',
    'caption',
    'description',
    'output',
    'result',
  ];
  for (const key of preferred) {
    if (typeof obj[key] === 'string' && (obj[key] as string).trim().length > 0) {
      return obj[key] as string;
    }
  }
  for (const value of Object.values(obj)) {
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return null;
}

function remapSingleStringField<T extends z.ZodTypeAny>(
  schema: T,
  parsed: unknown,
): z.infer<T> | null {
  const value = firstPlausibleStringValue(parsed);
  if (!value) return null;
  for (const key of schemaKeys(schema)) {
    const attempt = schema.safeParse({ [key]: value });
    if (attempt.success) return attempt.data;
  }
  return null;
}

function wrapPlainText<T extends z.ZodTypeAny>(schema: T, text: string): z.infer<T> | null {
  if (text.length < 50) return null;
  for (const key of schemaKeys(schema)) {
    const attempt = schema.safeParse({ [key]: text });
    if (attempt.success) return attempt.data;
  }
  return null;
}
