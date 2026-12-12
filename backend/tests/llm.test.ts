import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

const base: Config = {
  PORT: 4317,
  TOKEN: 'test-token-123456',
  EXTENSION_ID: 'abcdefghijklmnopabcdefghijklmnop',
  WORKSPACE_DIR: '/tmp/none',
  LLM_PROVIDER: 'openai',
  OPENAI_API_KEY: 'sk-test',
  OPENAI_MODEL: 'test-openai-model',
  OPENAI_BASE_URL: 'https://openai.test/v1',
  ANTHROPIC_API_KEY: 'ak-test',
  ANTHROPIC_MODEL: 'test-claude-model',
  ANTHROPIC_BASE_URL: 'https://anthropic.test/v1',
  CLAUDE_BIN: 'claude',
  RUN_TIMEOUT_MS: 300_000,
  SERVE_FIXTURES: '0', OPENAI_MAX_TOKENS: 8192, OPENAI_TEMPERATURE: 'none', ANTHROPIC_MAX_TOKENS: 8192, ANTHROPIC_TEMPERATURE: 0, LLM_TIMEOUT_MS: 120_000,
};
const health = { version: 't', playwright: async () => null, claudeCli: async () => null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const mappings = [{ stepId: 's1', tool: null, input: null, confidence: 0.9, reason: 'nav' }];

function post(app: ReturnType<typeof createApp>, body: unknown) {
  return request(app).post('/llm').set('Host', '127.0.0.1:4317').set('x-token', base.TOKEN).send(body as object);
}

describe('POST /llm', () => {
  it('calls OpenAI Chat Completions in JSON mode and returns the mappings', async () => {
    const fetch = vi.fn(async () => json({ model: 'test-openai-model-2026', choices: [{ message: { content: JSON.stringify({ mappings }) } }] }));
    const res = await post(createApp(base, health, { fetch }), { provider: 'openai', system: 'SYS', user: 'USER' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mappings, model: 'test-openai-model-2026', provider: 'openai' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://openai.test/v1/chat/completions');
    const sent = JSON.parse(String(init.body));
    expect(sent.response_format).toEqual({ type: 'json_object' });
    expect(sent.max_completion_tokens).toBe(8192);
    expect(sent).not.toHaveProperty('max_tokens');
    expect(sent).not.toHaveProperty('temperature');
    expect(sent.messages).toEqual([
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'USER' },
    ]);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-test');
  });

  it('calls Anthropic Messages with the system prompt separate and the retry turns appended', async () => {
    const fetch = vi.fn(async () => json({ model: 'test-claude-model', content: [{ type: 'text', text: '```json\n' + JSON.stringify({ mappings }) + '\n```' }] }));
    const res = await post(createApp(base, health, { fetch }), {
      provider: 'anthropic',
      system: 'SYS',
      user: 'USER',
      retry: { assistant: 'bad', user: 'Your previous output was not valid.' },
    });
    expect(res.status).toBe(200);
    expect(res.body.mappings).toEqual(mappings);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://anthropic.test/v1/messages');
    const sent = JSON.parse(String(init.body));
    expect(sent.system).toBe('SYS');
    expect(sent.max_tokens).toBe(8192);
    expect(sent.temperature).toBe(0);
    expect(sent.messages).toEqual([
      { role: 'user', content: 'USER' },
      { role: 'assistant', content: 'bad' },
      { role: 'user', content: 'Your previous output was not valid.' },
    ]);
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('ak-test');
    expect((init.headers as Record<string, string>)['anthropic-version']).toBe('2023-06-01');
  });

  it('sends the limits from .env, and leaves out "none"', async () => {
    const fetch = vi.fn(async () => json({ choices: [{ message: { content: JSON.stringify({ mappings }) } }], content: [{ type: 'text', text: JSON.stringify({ mappings }) }] }));
    const cfg = { ...base, OPENAI_MAX_TOKENS: 'none' as const, OPENAI_TEMPERATURE: 0.2, ANTHROPIC_MAX_TOKENS: 16000, ANTHROPIC_TEMPERATURE: 'none' as const };
    await post(createApp(cfg, health, { fetch }), { provider: 'openai', system: 'S', user: 'U' });
    await post(createApp(cfg, health, { fetch }), { provider: 'anthropic', system: 'S', user: 'U' });
    const oa = JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    const an = JSON.parse(String((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(oa).not.toHaveProperty('max_completion_tokens');
    expect(oa.temperature).toBe(0.2);
    expect(an.max_tokens).toBe(16000);
    expect(an).not.toHaveProperty('temperature');
  });

  it('says which limit to raise when the model runs out of tokens', async () => {
    const oa = vi.fn(async () => json({ choices: [{ finish_reason: 'length', message: { content: '' } }] }));
    const r1 = await post(createApp(base, health, { fetch: oa }), { provider: 'openai', system: 'S', user: 'U' });
    expect(r1.status).toBe(502);
    expect(r1.body.error).toMatch(/OPENAI_MAX_TOKENS/);
    const an = vi.fn(async () => json({ stop_reason: 'max_tokens', content: [] }));
    const r2 = await post(createApp(base, health, { fetch: an }), { provider: 'anthropic', system: 'S', user: 'U' });
    expect(r2.body.error).toMatch(/ANTHROPIC_MAX_TOKENS/);
  });

  it('uses LLM_PROVIDER when the request names none', async () => {
    const fetch = vi.fn(async () => json({ content: [{ type: 'text', text: JSON.stringify({ mappings }) }] }));
    const res = await post(createApp({ ...base, LLM_PROVIDER: 'anthropic' }, health, { fetch }), { system: 'S', user: 'U' });
    expect(res.body.provider).toBe('anthropic');
  });

  it('returns 502 with the raw text when the reply is not a mappings object', async () => {
    const fetch = vi.fn(async () => json({ choices: [{ message: { content: 'Sure! Here you go.' } }] }));
    const res = await post(createApp(base, health, { fetch }), { system: 'S', user: 'U' });
    expect(res.status).toBe(502);
    expect(res.body.raw).toBe('Sure! Here you go.');
  });

  it('returns 400 when the key or model is not configured', async () => {
    const fetch = vi.fn();
    const res = await post(createApp({ ...base, OPENAI_API_KEY: undefined }, health, { fetch }), { system: 'S', user: 'U' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/OPENAI_API_KEY/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('passes a provider error through as 502 without leaking the key', async () => {
    const fetch = vi.fn(async () => json({ error: { message: 'Incorrect API key provided' } }, 401));
    const res = await post(createApp(base, health, { fetch }), { system: 'S', user: 'U' });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/OpenAI returned HTTP 401/);
    expect(JSON.stringify(res.body)).not.toContain('sk-test');
  });

  it('rejects a bad request body and requires the token', async () => {
    const app = createApp(base, health, { fetch: vi.fn() });
    expect((await post(app, { provider: 'gemini', system: 'S', user: 'U' })).status).toBe(400);
    const noToken = await request(app).post('/llm').set('Host', '127.0.0.1:4317').send({ system: 'S', user: 'U' });
    expect(noToken.status).toBe(401);
  });
});
