import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

const base: Config = {
  PORT: 4317,
  TOKEN: 'test-token-123456',
  EXTENSION_ID: 'abcdefghijklmnopabcdefghijklmnop',
  WORKSPACE_DIR: '/tmp/none',
  LLM_PROVIDER: 'openai',
  OPENAI_BASE_URL: 'https://api.openai.com/v1',
  ANTHROPIC_BASE_URL: 'https://api.anthropic.com/v1',
  CLAUDE_BIN: 'claude',
  RUN_TIMEOUT_MS: 300_000,
  SERVE_FIXTURES: '1', OPENAI_MAX_TOKENS: 8192, OPENAI_TEMPERATURE: 'none', ANTHROPIC_MAX_TOKENS: 8192, ANTHROPIC_TEMPERATURE: 0, LLM_TIMEOUT_MS: 120_000,
};
const health = { version: '0.1.0', playwright: async () => null, claudeCli: async () => null };
const HOST = '127.0.0.1:4317';

describe('dev fixtures', () => {
  const app = createApp(base, health);

  it('serves the Embedded Widget Demo without a token when SERVE_FIXTURES=1', async () => {
    const res = await request(app).get('/fixtures/embedded-widget-demo/').set('Host', HOST);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('<iframe title="Cart widget"');
    const cart = await request(app).get('/fixtures/embedded-widget-demo/cart.html').set('Host', 'localhost:4317');
    expect(cart.status).toBe(200);
    expect(cart.text).toContain("name: 'add_to_cart'");
  });

  it('still applies the host guard', async () => {
    const res = await request(app).get('/fixtures/embedded-widget-demo/').set('Host', 'evil.example:4317');
    expect(res.status).toBe(403);
  });

  it('answers 404 for missing files and refuses paths outside the folder', async () => {
    expect((await request(app).get('/fixtures/embedded-widget-demo/nope.html').set('Host', HOST)).status).toBe(404);
    const up = await request(app).get('/fixtures/..%2Fpackage.json').set('Host', HOST);
    expect([403, 404]).toContain(up.status);
    expect(up.text).not.toContain('"name"');
  });

  it('is off by default: the token guard answers', async () => {
    const off = createApp({ ...base, SERVE_FIXTURES: '0' }, health);
    const res = await request(off).get('/fixtures/embedded-widget-demo/').set('Host', HOST);
    expect(res.status).toBe(401);
  });
});
