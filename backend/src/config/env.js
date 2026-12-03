import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
const envSchema = z.object({
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().regex(/^gemini-[a-z0-9.-]+$/).default('gemini-3.8-flash'),
  GEMINI_ALLOWED_MODELS: z.string().default('gemini-3.8-flash,gemini-4-hydrogen'),
  GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(8192).max(65536).default(16384),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(180000),
  GEMINI_REPAIR_ATTEMPTS: z.coerce.number().int().min(0).max(1).default(1),
  HOST: z.string().default('127.0.0.1'), PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  API_ACCESS_TOKEN: z.string().default(''),
  MAX_CONCURRENT_GENERATIONS: z.coerce.number().int().min(1).max(10).default(2),
  MAX_GENERATIONS_PER_MINUTE: z.coerce.number().int().min(1).max(100).default(10),
});
export function loadConfig(env = process.env) {
  const p = envSchema.parse(env);
  const allowedModels = [...new Set(p.GEMINI_ALLOWED_MODELS.split(',').map(s => s.trim()).filter(Boolean))];
  if (!allowedModels.length || allowedModels.some(s => !/^gemini-[a-z0-9.-]+$/.test(s)) || !allowedModels.includes(p.GEMINI_MODEL)) throw new Error('기본 모델은 GEMINI_ALLOWED_MODELS에 포함되어야 합니다.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(p.HOST) && p.API_ACCESS_TOKEN.length < 32) throw new Error('외부 바인딩에는 32자 이상의 API_ACCESS_TOKEN이 필요합니다.');
  return { apiKey: p.GEMINI_API_KEY.trim(), defaultModel: p.GEMINI_MODEL, allowedModels, maxOutputTokens: p.GEMINI_MAX_OUTPUT_TOKENS, timeoutMs: p.GEMINI_TIMEOUT_MS, repairAttempts: p.GEMINI_REPAIR_ATTEMPTS, host: p.HOST, port: p.PORT, accessToken: p.API_ACCESS_TOKEN, maxConcurrent: p.MAX_CONCURRENT_GENERATIONS, perMinute: p.MAX_GENERATIONS_PER_MINUTE };
}
