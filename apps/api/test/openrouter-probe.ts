import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function collectOpenRouterKeys(): Array<{ label: string; key: string }> {
  const names = [
    'OPENAI_API_KEY_1',
    'OPENAI_API_KEY_2',
    'OPENAI_API_KEY_3',
    'OPENAI_API_KEY_4',
    'OPENAI_API_KEY_5',
    'OPENAI_API_KEY',
    'OPENROUTER_API_KEY',
  ];
  const seen = new Set<string>();
  const out: Array<{ label: string; key: string }> = [];
  for (const name of names) {
    const val = (process.env[name] ?? '').trim();
    if (val && !seen.has(val)) {
      seen.add(val);
      out.push({ label: name, key: val });
    }
  }
  return out;
}

function maskKey(key: string): string {
  if (key.length <= 12) return '***';
  return `${key.slice(0, 8)}...${key.slice(-4)}`;
}

const log = (msg: string) => process.stdout.write(`${msg}\n`);
const logErr = (msg: string) => process.stderr.write(`${msg}\n`);

async function probeModel(modelName: string, keyLabel: string, apiKey: string): Promise<void> {
  const startedAt = Date.now();
  const provider = createOpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey,
  });

  log(`\n[PROBE] Model=${modelName} | Key=${keyLabel} (${maskKey(apiKey)})`);
  try {
    const result = await generateText({
      model: provider.chat(modelName),
      prompt: 'Reply in 2 short sentences: What is Redis used for in a Node.js backend?',
      temperature: 0.3,
      maxOutputTokens: 300,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(25_000),
    });

    const elapsed = Date.now() - startedAt;
    const text = result.text.trim();
    const reasoning = result.reasoningText?.trim() ?? '';
    log(
      `[SUCCESS] (${elapsed}ms) finishReason=${result.finishReason} textLen=${text.length} reasoningLen=${reasoning.length}\nAnswer:\n${text || `(empty text; reasoning preview: ${reasoning.slice(0, 200)})`}`,
    );
  } catch (error: unknown) {
    const elapsed = Date.now() - startedAt;
    const errObj = error as { statusCode?: unknown; status?: unknown; message?: string };
    const status = errObj?.statusCode ?? errObj?.status ?? 'unknown';
    const message = error instanceof Error ? error.message : String(error);
    logErr(`[ERROR] (${elapsed}ms) status=${String(status)} message=${message}`);
  }
}

async function main(): Promise<void> {
  const keys = collectOpenRouterKeys();
  const models = [
    process.env.OPENAI_FIRST_AI_MODEL?.trim(),
    process.env.OPENAI_SECOUND_AI_MODEL?.trim(),
  ].filter((m): m is string => Boolean(m));

  if (keys.length === 0) {
    logErr('No OpenRouter API keys found in apps/api/.env');
    process.exitCode = 1;
    return;
  }

  if (models.length === 0) {
    logErr('No OpenRouter models found (OPENAI_FIRST_AI_MODEL / OPENAI_SECOUND_AI_MODEL)');
    process.exitCode = 1;
    return;
  }

  log(`Found ${keys.length} OpenRouter key(s) and ${models.length} model(s).`);

  for (const modelName of models) {
    for (const entry of keys) {
      await probeModel(modelName, entry.label, entry.key);
    }
  }
}

void main();
