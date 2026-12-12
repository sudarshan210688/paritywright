import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.js';

const base = { TOKEN: 'a-real-secret-123', EXTENSION_ID: 'abcdefghijklmnopabcdefghijklmnop', WORKSPACE_DIR: 'D:\\ws' };

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c.PORT).toBe(4317);
    expect(c.LLM_PROVIDER).toBe('openai');
  });

  it('refuses the placeholder token', () => {
    expect(() => loadConfig({ ...base, TOKEN: 'change-me' })).toThrow(ConfigError);
  });

  it('refuses a short token', () => {
    expect(() => loadConfig({ ...base, TOKEN: 'short' })).toThrow(/at least 12/);
  });

  it('refuses a malformed extension id', () => {
    expect(() => loadConfig({ ...base, EXTENSION_ID: 'not-an-id' })).toThrow(/EXTENSION_ID/);
  });

  it('lists every problem at once', () => {
    try {
      loadConfig({});
      throw new Error('expected ConfigError');
    } catch (e) {
      expect((e as Error).message).toMatch(/TOKEN/);
      expect((e as Error).message).toMatch(/EXTENSION_ID/);
      expect((e as Error).message).toMatch(/WORKSPACE_DIR/);
    }
  });

  it('reads the model limits, with defaults, "none" and empty values', () => {
    const d = loadConfig(base);
    expect([d.OPENAI_MAX_TOKENS, d.OPENAI_TEMPERATURE, d.ANTHROPIC_MAX_TOKENS, d.ANTHROPIC_TEMPERATURE, d.LLM_TIMEOUT_MS]).toEqual([8192, 'none', 8192, 0, 120_000]);
    const c = loadConfig({ ...base, OPENAI_MAX_TOKENS: 'none', OPENAI_TEMPERATURE: '0.3', ANTHROPIC_MAX_TOKENS: '32000', ANTHROPIC_TEMPERATURE: 'none', LLM_TIMEOUT_MS: '' });
    expect([c.OPENAI_MAX_TOKENS, c.OPENAI_TEMPERATURE, c.ANTHROPIC_MAX_TOKENS, c.ANTHROPIC_TEMPERATURE, c.LLM_TIMEOUT_MS]).toEqual(['none', 0.3, 32000, 'none', 120_000]);
    expect(() => loadConfig({ ...base, ANTHROPIC_MAX_TOKENS: 'none' })).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, ANTHROPIC_TEMPERATURE: '1.5' })).toThrow(/ANTHROPIC_TEMPERATURE/);
    expect(() => loadConfig({ ...base, OPENAI_MAX_TOKENS: '10' })).toThrow(/OPENAI_MAX_TOKENS/);
  });
});
