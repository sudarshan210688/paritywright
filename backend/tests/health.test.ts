import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

const EXT = 'abcdefghijklmnopabcdefghijklmnop';
const config: Config = {
  PORT: 4317,
  TOKEN: 'test-token-123456',
  EXTENSION_ID: EXT,
  WORKSPACE_DIR: '/tmp/none',
  LLM_PROVIDER: 'openai',
  OPENAI_BASE_URL: 'https://api.openai.com/v1',
  ANTHROPIC_BASE_URL: 'https://api.anthropic.com/v1',
  CLAUDE_BIN: 'claude',
  RUN_TIMEOUT_MS: 300_000,
  SERVE_FIXTURES: '0', OPENAI_MAX_TOKENS: 8192, OPENAI_TEMPERATURE: 'none', ANTHROPIC_MAX_TOKENS: 8192, ANTHROPIC_TEMPERATURE: 0, LLM_TIMEOUT_MS: 120_000,
};
const app = createApp(config, {
  version: '0.1.0',
  playwright: async () => '1.64.0',
  claudeCli: async () => null,
});
const HOST = '127.0.0.1:4317';
const ORIGIN = `chrome-extension://${EXT}`;

describe('GET /health', () => {
  it('returns 200 with versions when the token is right', async () => {
    const res = await request(app).get('/health').set('Host', HOST).set('x-token', config.TOKEN);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, version: '0.1.0', playwright: '1.64.0', claudeCli: null });
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get('/health').set('Host', HOST);
    expect(res.status).toBe(401);
  });

  it('returns 401 with a wrong token', async () => {
    const res = await request(app).get('/health').set('Host', HOST).set('x-token', 'wrong-token-000000');
    expect(res.status).toBe(401);
  });

  it('allows the extension origin and sends the CORS header', async () => {
    const res = await request(app).get('/health').set('Host', HOST).set('Origin', ORIGIN).set('x-token', config.TOKEN);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('answers the CORS preflight from the extension without a token', async () => {
    const res = await request(app)
      .options('/health')
      .set('Host', HOST)
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'x-token');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('rejects any other origin with 403, even with the right token', async () => {
    const res = await request(app).get('/health').set('Host', HOST).set('Origin', 'https://evil.example').set('x-token', config.TOKEN);
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects a foreign Host header (DNS rebinding) with 403', async () => {
    const res = await request(app).get('/health').set('Host', 'evil.example:4317').set('x-token', config.TOKEN);
    expect(res.status).toBe(403);
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/nope').set('Host', HOST).set('x-token', config.TOKEN);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found' });
  });
});
