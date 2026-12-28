import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Always resolve payguard root whether running from server/ (tsx) or dist/server/ (node)
export const PROJECT_ROOT = path.resolve(
  __dirname,
  __dirname.includes(`${path.sep}dist${path.sep}`) ? '../..' : '..'
);

// Load only payguard/.env (never fall back to parent directories)
dotenv.config({ path: path.join(PROJECT_ROOT, '.env') });

export const config = {
  port: Number(process.env.PORT || 8080),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim(),
  maxUploadBytes: 10 * 1024 * 1024, // 10 MB per file
  samplesDir: path.join(PROJECT_ROOT, 'samples'),
  clientDistDir: path.join(PROJECT_ROOT, 'client', 'dist'),
};

export function hasGeminiKey(): boolean {
  return config.geminiApiKey.trim().length > 0;
}
