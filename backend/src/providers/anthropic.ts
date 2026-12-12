import { type Completion, type CompletionRequest, type FetchLike, PROVIDER_TIMEOUT_MS, ProviderError, type ProviderLimits, providerFailure } from './types.js';

/** Anthropic Messages API. max_tokens is required; temperature only when set. */
export async function anthropicComplete(
  req: CompletionRequest,
  cfg: { apiKey?: string | undefined; model?: string | undefined; baseUrl: string; limits?: ProviderLimits },
  fetchImpl: FetchLike = fetch,
): Promise<Completion> {
  if (!cfg.apiKey) throw new ProviderError('Set ANTHROPIC_API_KEY in backend/.env to use Anthropic.', 400);
  if (!cfg.model) throw new ProviderError('Set ANTHROPIC_MODEL in backend/.env to use Anthropic.', 400);
  const limits: ProviderLimits = cfg.limits ?? { maxTokens: 8192, temperature: 0 };
  const maxTokens = limits.maxTokens === 'none' ? 8192 : limits.maxTokens;
  const res = await fetchImpl(`${cfg.baseUrl.replace(/\/$/, '')}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: maxTokens,
      ...(limits.temperature !== 'none' ? { temperature: limits.temperature } : {}),
      system: req.system,
      messages: req.turns,
    }),
    signal: AbortSignal.timeout(limits.timeoutMs ?? PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok) throw await providerFailure('Anthropic', res);
  const body = (await res.json()) as { model?: string; stop_reason?: string; content?: Array<{ type?: string; text?: string }> };
  const text = (body.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  if (!text) {
    throw new ProviderError(
      body.stop_reason === 'max_tokens' ? 'Anthropic hit the token limit before answering. Raise ANTHROPIC_MAX_TOKENS in backend/.env.' : 'Anthropic returned no text content.',
      502,
    );
  }
  return { text, model: body.model ?? cfg.model };
}
