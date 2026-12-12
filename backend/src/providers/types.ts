export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  system: string;
  turns: ChatTurn[];
}

export interface Completion {
  text: string;
  model: string;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export type FetchLike = typeof fetch;

export const PROVIDER_TIMEOUT_MS = 120_000;

/** Request limits from backend/.env; "none" leaves the field out of the request. */
export interface ProviderLimits {
  maxTokens: number | 'none';
  temperature: number | 'none';
  timeoutMs?: number;
}

/** Short, key-free error text from a provider response. */
export async function providerFailure(name: string, res: Response): Promise<ProviderError> {
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: unknown } | string };
    detail = typeof body.error === 'string' ? body.error : String(body.error?.message ?? '');
  } catch {
    /* no JSON body */
  }
  return new ProviderError(`${name} returned HTTP ${res.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`, 502);
}
