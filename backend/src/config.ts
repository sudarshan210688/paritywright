import { z } from 'zod';

/** An empty value in .env (KEY=) counts as unset, so the default applies. */
const unsetIfEmpty = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
/** A number in [min, max], or "none" to leave the setting out of the request. */
const numberOrNone = (min: number, max: number, int: boolean, fallback: number | 'none') =>
  z.preprocess(
    unsetIfEmpty,
    z
      .union([z.literal('none'), (int ? z.coerce.number().int() : z.coerce.number()).min(min).max(max)], {
        message: `must be a number from ${min} to ${max}, or "none"`,
      })
      .default(fallback),
  );
/** A whole number in [min, max]; empty or missing = the default. */
const intIn = (min: number, max: number, fallback: number) => z.preprocess(unsetIfEmpty, z.coerce.number().int().min(min).max(max).default(fallback));

export const Config = z.object({
  PORT: z.coerce.number().int().min(1024).max(65535).default(4317),
  TOKEN: z
    .string()
    .trim()
    .min(12, 'TOKEN must be at least 12 characters')
    .refine((t) => t !== 'change-me', 'TOKEN is still "change-me": set a random value in backend/.env'),
  EXTENSION_ID: z.string().regex(/^[a-p]{32}$/, 'EXTENSION_ID must be the 32-letter extension ID'),
  WORKSPACE_DIR: z.string().trim().min(1, 'WORKSPACE_DIR is required'),
  LLM_PROVIDER: z.enum(['openai', 'anthropic']).default('openai'),
  OPENAI_API_KEY: z.string().trim().optional(),
  OPENAI_MODEL: z.string().trim().optional(),
  OPENAI_BASE_URL: z.string().trim().url().default('https://api.openai.com/v1'),
  ANTHROPIC_API_KEY: z.string().trim().optional(),
  ANTHROPIC_MODEL: z.string().trim().optional(),
  ANTHROPIC_BASE_URL: z.string().trim().url().default('https://api.anthropic.com/v1'),
  /** Sent as max_completion_tokens (newer OpenAI models reject max_tokens); "none" = model default. */
  OPENAI_MAX_TOKENS: numberOrNone(256, 200_000, true, 8192),
  /** "none" (default) = not sent: newer OpenAI models accept only their default temperature. */
  OPENAI_TEMPERATURE: numberOrNone(0, 2, false, 'none'),
  /** Required by the Anthropic Messages API. */
  ANTHROPIC_MAX_TOKENS: intIn(256, 200_000, 8192),
  /** 0 by default (repeatable answers); "none" = not sent. */
  ANTHROPIC_TEMPERATURE: numberOrNone(0, 1, false, 0),
  /** Time limit for one fallback model call. */
  LLM_TIMEOUT_MS: intIn(10_000, 600_000, 120_000),
  /** Claude Code CLI used for Agent Run. */
  CLAUDE_BIN: z.string().trim().min(1).default('claude'),
  /** Time limit for one Playwright run or one agent run. */
  RUN_TIMEOUT_MS: z.coerce.number().int().min(10_000).max(3_600_000).default(300_000),
  /** Dev only: 1 serves the test pages in backend/fixtures at /fixtures/ (no token). */
  SERVE_FIXTURES: z.enum(['0', '1']).default('0'),
});
export type Config = z.infer<typeof Config>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** Validates environment variables. Throws ConfigError listing every problem. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const r = Config.safeParse(env);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new ConfigError(`Invalid backend/.env:\n${lines.join('\n')}`);
  }
  return r.data;
}
