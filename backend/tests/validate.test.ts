import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

const config: Config = {
  PORT: 4317, TOKEN: 'test-token-123456', EXTENSION_ID: 'abcdefghijklmnopabcdefghijklmnop', WORKSPACE_DIR: '/tmp/none', LLM_PROVIDER: 'openai',
  OPENAI_BASE_URL: 'https://api.openai.com/v1', ANTHROPIC_BASE_URL: 'https://api.anthropic.com/v1',
  CLAUDE_BIN: 'claude',
  RUN_TIMEOUT_MS: 300_000,
  SERVE_FIXTURES: '0', OPENAI_MAX_TOKENS: 8192, OPENAI_TEMPERATURE: 'none', ANTHROPIC_MAX_TOKENS: 8192, ANTHROPIC_TEMPERATURE: 0, LLM_TIMEOUT_MS: 120_000,
};
const app = createApp(config, { version: 't', playwright: async () => null, claudeCli: async () => null });
const post = (body: unknown) => request(app).post('/validate').set('Host', '127.0.0.1:4317').set('x-token', config.TOKEN).send(body as object);

const cartSchema = {
  type: 'object',
  required: ['cart'],
  properties: {
    cart: {
      type: 'object',
      required: ['line_items'],
      properties: {
        line_items: {
          type: 'array',
          items: { type: 'object', required: ['item', 'quantity'], properties: { item: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }, quantity: { type: 'integer', minimum: 1 } } },
        },
      },
    },
  },
};

describe('POST /validate', () => {
  it('accepts a valid input', async () => {
    const res = await post({ schema: cartSchema, input: { cart: { line_items: [{ item: { id: 'gid://x/1' }, quantity: 1 }] } } });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ valid: true, errors: [] });
  });

  it('reports every error with its path', async () => {
    const res = await post({ schema: cartSchema, input: { cart: { line_items: [{ item: {}, quantity: '2' }] } } });
    expect(res.body.valid).toBe(false);
    const paths = res.body.errors.map((e: { path: string }) => e.path);
    expect(paths).toContain('/cart/line_items/0/item');
    expect(paths).toContain('/cart/line_items/0/quantity');
  });

  it('names an unexpected property', async () => {
    const res = await post({ schema: { type: 'object', additionalProperties: false, properties: { a: { type: 'string' } } }, input: { a: 'x', b: 1 } });
    expect(res.body.errors[0]).toEqual({ path: '/', message: 'must NOT have additional properties: b' });
  });

  it('tolerates unknown keywords in page schemas', async () => {
    const res = await post({ schema: { type: 'object', 'x-widget': 'cart', properties: {} }, input: {} });
    expect(res.body.valid).toBe(true);
  });

  it('rejects an invalid schema or body', async () => {
    expect((await post({ schema: { type: 'nonsense' }, input: {} })).status).toBe(400);
    expect((await post({ input: {} })).status).toBe(400);
  });
});
