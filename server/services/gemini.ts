import { GoogleGenAI } from '@google/genai';
import { config, hasGeminiKey } from '../config.js';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!hasGeminiKey()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it to payguard/.env and restart the server.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return cachedClient;
}

export function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (config.geminiApiKey) {
    return raw.split(config.geminiApiKey).join('[REDACTED]');
  }
  return raw;
}

export async function withSingleRetry<T>(
  operation: () => Promise<T>,
  label: string
): Promise<T> {
  let firstError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await operation();
    } catch (err) {
      const msg = sanitizeErrorMessage(err);
      if (attempt === 1) {
        firstError = err;
        console.warn(`[Gemini] ${label} failed on attempt 1 (${msg}); retrying once...`);
        await new Promise((resolve) => setTimeout(resolve, 600));
      } else {
        console.error(`[Gemini] ${label} failed on retry attempt 2 (${msg})`);
        throw new Error(`${label} failed after retry: ${msg}`, { cause: firstError });
      }
    }
  }
  throw new Error(`${label} failed unexpectedly.`);
}
