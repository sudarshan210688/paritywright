import { Router } from 'express';
import { z } from 'zod';
import type { Config } from '../config.js';
import { anthropicComplete } from '../providers/anthropic.js';
import { openaiComplete } from '../providers/openai.js';
import { type ChatTurn, type FetchLike, ProviderError } from '../providers/types.js';

export const LlmRequest = z.object({
  provider: z.enum(['openai', 'anthropic']).optional(),
  system: z.string().min(1).max(60_000),
  user: z.string().min(1).max(400_000),
  retry: z.object({ assistant: z.string().max(200_000), user: z.string().min(1).max(5_000) }).optional(),
});

const MappingsEnvelope = z.object({ mappings: z.array(z.unknown()) });

/** Pulls the JSON object out of a model reply (tolerates ```json fences or stray text). */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object found in the model reply.');
  return JSON.parse(text.slice(start, end + 1)) as unknown;
}

/**
 * POST /llm — fallback mapping through OpenAI (Chat Completions) or Anthropic (Messages).
 * The extension validates the mappings against its steps and tools; this route only checks the envelope.
 * 502 + raw text when the model's reply is not a { mappings: [...] } object, so the extension can retry once.
 */
export function llmRouter(config: Config, fetchImpl: FetchLike = fetch): Router {
  const r = Router();
  r.post('/llm', async (req, res) => {
    const parsed = LlmRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: `Invalid request: ${parsed.error.issues[0]?.path.join('.') || 'body'} ${parsed.error.issues[0]?.message ?? ''}`.trim() });
      return;
    }
    const { system, user, retry } = parsed.data;
    const provider = parsed.data.provider ?? config.LLM_PROVIDER;
    const turns: ChatTurn[] = [{ role: 'user', content: user }];
    if (retry) turns.push({ role: 'assistant', content: retry.assistant }, { role: 'user', content: retry.user });

    let completion;
    try {
      completion =
        provider === 'openai'
          ? await openaiComplete(
              { system, turns },
              {
                apiKey: config.OPENAI_API_KEY,
                model: config.OPENAI_MODEL,
                baseUrl: config.OPENAI_BASE_URL,
                limits: { maxTokens: config.OPENAI_MAX_TOKENS, temperature: config.OPENAI_TEMPERATURE, timeoutMs: config.LLM_TIMEOUT_MS },
              },
              fetchImpl,
            )
          : await anthropicComplete(
              { system, turns },
              {
                apiKey: config.ANTHROPIC_API_KEY,
                model: config.ANTHROPIC_MODEL,
                baseUrl: config.ANTHROPIC_BASE_URL,
                limits: { maxTokens: config.ANTHROPIC_MAX_TOKENS, temperature: config.ANTHROPIC_TEMPERATURE, timeoutMs: config.LLM_TIMEOUT_MS },
              },
              fetchImpl,
            );
    } catch (e) {
      if (e instanceof ProviderError) res.status(e.status).json({ error: e.message });
      else if ((e as Error).name === 'TimeoutError') res.status(504).json({ error: `${provider} did not answer in time.` });
      else res.status(502).json({ error: `${provider} request failed: ${(e as Error).message}` });
      return;
    }

    let envelope;
    try {
      envelope = MappingsEnvelope.parse(extractJson(completion.text));
    } catch (e) {
      res.status(502).json({ error: `The model reply is not a { "mappings": [...] } object: ${(e as Error).message}`, raw: completion.text.slice(0, 200_000) });
      return;
    }
    res.json({ mappings: envelope.mappings, model: completion.model, provider });
  });
  return r;
}
