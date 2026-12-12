import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { mapSession } from '../src/sidepanel/llm/mapper';
import type { GemmaClient } from '../src/sidepanel/llm/engine';
import type { Session } from '../src/shared/types';

const session = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/session.addToBag.json'), 'utf8')) as Session;
const settings = { backendUrl: 'http://127.0.0.1:4317', token: 'test-token-123456', fallbackProvider: 'openai' as const, gemmaContextTokens: 8192, gemmaMaxOutputTokens: 4096, gemmaTemperature: 0 };
const answer = {
  mappings: session.steps.map((s) => ({ stepId: s.id, tool: s.id === 's4' ? 'create_cart' : null, input: s.id === 's4' ? { cart: { line_items: [] } } : null, confidence: 0.9, reason: 'r' })),
};

function fakeGemma(replies: string[], loads = true): GemmaClient {
  return {
    state: loads ? { kind: 'ready', model: 'gemma-4-E4B', backend: 'gpu', loadMs: 1 } : { kind: 'failed', error: 'no WebGPU', tried: [] },
    load: vi.fn(async () => loads),
    chat: vi.fn(async () => ({ text: replies.shift() ?? '', ttftMs: 10, totalMs: 20 })),
    cancel: vi.fn(),
  } as unknown as GemmaClient;
}

const okFetch = () =>
  vi.fn(async () => new Response(JSON.stringify({ mappings: answer.mappings, model: 'm', provider: 'openai' }), { status: 200 }));

describe('mapSession', () => {
  it('uses Gemma when its answer is valid', async () => {
    const gemma = fakeGemma([JSON.stringify(answer)]);
    const fetchImpl = okFetch();
    const r = await mapSession(session, { settings, gemma, fallbackOnly: false, onStatus: () => undefined, fetchImpl });
    expect(r.mappings.every((m) => m.model === 'gemma' && !m.confirmed)).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(gemma.load).toHaveBeenCalledWith(8192);
    expect((gemma.chat as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toEqual({ maxOutputTokens: 4096, temperature: 0 });
    expect(r.timings[0]).toEqual({ model: 'gemma', ttftMs: 10, totalMs: 20 });
  });

  it('retries Gemma once with the §5.5.3 message, then accepts', async () => {
    const gemma = fakeGemma(['not json at all', JSON.stringify(answer)]);
    const r = await mapSession(session, { settings, gemma, fallbackOnly: false, onStatus: () => undefined, fetchImpl: okFetch() });
    expect(r.mappings[3]!.model).toBe('gemma');
    const second = (gemma.chat as ReturnType<typeof vi.fn>).mock.calls[1]![0] as Array<{ role: string; content: string }>;
    expect(second.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(second[3]!.content.startsWith('Your previous output was not valid.')).toBe(true);
  });

  it('falls back to the backend after two bad Gemma answers', async () => {
    const gemma = fakeGemma(['{}', '{"mappings": []}']);
    const fetchImpl = okFetch();
    const r = await mapSession(session, { settings, gemma, fallbackOnly: false, onStatus: () => undefined, fetchImpl });
    expect(r.mappings[0]!.model).toBe('openai');
    expect(r.notes.join(' ')).toContain('Gemma output rejected');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:4317/llm');
    expect((init.headers as Record<string, string>)['x-token']).toBe('test-token-123456');
  });

  it('goes straight to the fallback when Gemma cannot load', async () => {
    const gemma = fakeGemma([], false);
    const r = await mapSession(session, { settings, gemma, fallbackOnly: false, onStatus: () => undefined, fetchImpl: okFetch() });
    expect(gemma.chat).not.toHaveBeenCalled();
    expect(r.notes[0]).toContain('Gemma unavailable: no WebGPU');
    expect(r.mappings[0]!.model).toBe('openai');
  });

  it('retries the backend once when the model reply is not valid', async () => {
    const replies = [
      new Response(JSON.stringify({ error: 'not a mappings object', raw: 'Sure!' }), { status: 502 }),
      new Response(JSON.stringify({ mappings: answer.mappings, model: 'm', provider: 'openai' }), { status: 200 }),
    ];
    const fetchImpl = vi.fn(async () => replies.shift()!);
    const r = await mapSession(session, { settings, gemma: fakeGemma([]), fallbackOnly: true, onStatus: () => undefined, fetchImpl });
    expect(r.mappings).toHaveLength(5);
    const body = JSON.parse(String((fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(body.retry.assistant).toBe('Sure!');
    expect(body.retry.user.startsWith('Your previous output was not valid.')).toBe(true);
  });

  it('reports a clear error when everything fails', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: 'Set OPENAI_API_KEY in backend/.env to use OpenAI.' }), { status: 400 }));
    await expect(mapSession(session, { settings, gemma: fakeGemma([]), fallbackOnly: true, onStatus: () => undefined, fetchImpl })).rejects.toThrow(
      'Set OPENAI_API_KEY',
    );
  });
});
