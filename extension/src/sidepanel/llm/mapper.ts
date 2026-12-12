/**
 * Mapping flow (§5.5.4): for each chunk, Gemma → one retry → fallback provider via the backend
 * (which also gets one retry). Every answer is validated against the chunk before it is used.
 */
import { LlmResponse, type ModelMapping, type Settings } from '../../shared/schemas';
import type { Mapping, MappingModel, Session } from '../../shared/types';
import type { ChatMessage, GenerationConfig } from './protocol';
import type { GemmaClient } from './engine';
import { buildMappingPrompts, buildRetryMessage } from './prompt';
import { extractJson, validateMappings } from './validate';

export interface MapTimings {
  model: MappingModel;
  ttftMs: number | null;
  totalMs: number;
}

export interface MapResult {
  mappings: Mapping[];
  timings: MapTimings[];
  notes: string[];
}

export interface MapOptions {
  settings: Settings;
  gemma: GemmaClient;
  /** Skip Gemma and go straight to the fallback provider. */
  fallbackOnly: boolean;
  onStatus: (text: string) => void;
  fetchImpl?: typeof fetch;
}

type Attempt = { ok: true; mappings: ModelMapping[] } | { ok: false; error: string };

async function viaGemma(gemma: GemmaClient, config: GenerationConfig, system: string, user: string, check: (raw: unknown) => Attempt, timings: MapTimings[]): Promise<Attempt> {
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  let last: Attempt = { ok: false, error: 'not run' };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await gemma.chat(messages, config);
    timings.push({ model: 'gemma', ttftMs: r.ttftMs, totalMs: r.totalMs });
    try {
      last = check(extractJson(r.text));
    } catch (e) {
      last = { ok: false, error: (e as Error).message };
    }
    if (last.ok) return last;
    messages.push({ role: 'assistant', content: r.text }, { role: 'user', content: buildRetryMessage(last.error) });
  }
  return last;
}

async function viaBackend(opts: MapOptions, system: string, user: string, check: (raw: unknown) => Attempt, timings: MapTimings[]): Promise<Attempt> {
  const f = opts.fetchImpl ?? fetch;
  const provider = opts.settings.fallbackProvider;
  let retry: { assistant: string; user: string } | undefined;
  let last: Attempt = { ok: false, error: 'not run' };
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = performance.now();
    const res = await f(`${opts.settings.backendUrl}/llm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-token': opts.settings.token },
      body: JSON.stringify({ provider, system, user, ...(retry ? { retry } : {}) }),
    });
    const body = (await res.json().catch(() => null)) as unknown;
    timings.push({ model: provider, ttftMs: null, totalMs: Math.round(performance.now() - t0) });
    if (res.status === 401) return { ok: false, error: 'Backend rejected the token. Check Settings.' };
    if (!res.ok) {
      const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : `HTTP ${res.status}`;
      const raw = body && typeof body === 'object' && 'raw' in body ? String((body as { raw: unknown }).raw) : '';
      last = { ok: false, error: msg };
      if (res.status !== 502 || !raw) return last; // only a bad model answer is worth a retry
      retry = { assistant: raw, user: buildRetryMessage(msg) };
      continue;
    }
    const parsed = LlmResponse.safeParse(body);
    if (!parsed.success) return { ok: false, error: 'Unexpected /llm response.' };
    last = check({ mappings: parsed.data.mappings });
    if (last.ok) return last;
    retry = { assistant: JSON.stringify({ mappings: parsed.data.mappings }), user: buildRetryMessage(last.error) };
  }
  return last;
}

const toMapping = (m: ModelMapping, model: MappingModel): Mapping => ({ ...m, model, confirmed: false });

export async function mapSession(session: Session, opts: MapOptions): Promise<MapResult> {
  const prompts = buildMappingPrompts(session);
  const mappings: Mapping[] = [];
  const timings: MapTimings[] = [];
  const notes: string[] = [];
  let useGemma = !opts.fallbackOnly;
  const gemmaConfig: GenerationConfig = { maxOutputTokens: opts.settings.gemmaMaxOutputTokens, temperature: opts.settings.gemmaTemperature };

  if (useGemma) {
    opts.onStatus('Loading Gemma…');
    if (!(await opts.gemma.load(opts.settings.gemmaContextTokens))) {
      const s = opts.gemma.state;
      notes.push(`Gemma unavailable: ${s.kind === 'failed' ? [s.error, ...s.tried].join(' · ') : 'not loaded'}`);
      useGemma = false;
    }
  }

  for (const [i, p] of prompts.entries()) {
    const label = prompts.length > 1 ? ` (part ${i + 1} of ${prompts.length})` : '';
    const check = (raw: unknown): Attempt => validateMappings(raw, p.steps, session.tools);
    let result: Attempt | null = null;
    let model: MappingModel = 'gemma';
    if (useGemma) {
      opts.onStatus(`Mapping with Gemma${label}…`);
      try {
        result = await viaGemma(opts.gemma, gemmaConfig, p.system, p.user, check, timings);
      } catch (e) {
        result = { ok: false, error: (e as Error).message };
      }
      if (!result.ok) notes.push(`Gemma output rejected${label}: ${result.error}`);
    }
    if (!result?.ok) {
      model = opts.settings.fallbackProvider;
      opts.onStatus(`Mapping with ${model === 'openai' ? 'OpenAI' : 'Anthropic'}${label}…`);
      result = await viaBackend(opts, p.system, p.user, check, timings);
      if (!result.ok) throw new Error(`Mapping failed${label}: ${result.error}${notes.length ? ` (${notes.join('; ')})` : ''}`);
    }
    mappings.push(...result.mappings.map((m) => toMapping(m, model)));
  }
  return { mappings, timings, notes };
}
