import { type Completion, type CompletionRequest, type FetchLike, PROVIDER_TIMEOUT_MS, ProviderError, type ProviderLimits, providerFailure } from './types.js';

/** OpenAI Chat Completions only (no Responses API), JSON mode. Token cap as max_completion_tokens; temperature only when set. */
export async function openaiComplete(
  req: CompletionRequest,
  cfg: { apiKey?: string | undefined; model?: string | undefined; baseUrl: string; limits?: ProviderLimits },
  fetchImpl: FetchLike = fetch,
): Promise<Completion> {
  if (!cfg.apiKey) throw new ProviderError('Set OPENAI_API_KEY in backend/.env to use OpenAI.', 400);
  if (!cfg.model) throw new ProviderError('Set OPENAI_MODEL in backend/.env to use OpenAI.', 400);
  const limits: ProviderLimits = cfg.limits ?? { maxTokens: 8192, temperature: 'none' };
  const res = await fetchImpl(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      ...(limits.maxTokens !== 'none' ? { max_completion_tokens: limits.maxTokens } : {}),
      ...(limits.temperature !== 'none' ? { temperature: limits.temperature } : {}),
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: req.system }, ...req.turns],
    }),
    signal: AbortSignal.timeout(limits.timeoutMs ?? PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok) throw await providerFailure('OpenAI', res);
  const body = (await res.json()) as { model?: string; choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }> };
  const choice = body.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text !== 'string' || (!text && choice?.finish_reason === 'length')) {
    throw new ProviderError(
      choice?.finish_reason === 'length'
        ? 'OpenAI hit the token limit before answering. Raise OPENAI_MAX_TOKENS in backend/.env.'
        : 'OpenAI returned no message content.',
      502,
    );
  }
  return { text, model: body.model ?? cfg.model };
}
