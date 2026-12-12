import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, HealthResponse, Settings } from '../src/shared/schemas';

describe('Settings schema', () => {
  it('accepts a local backend URL and a token', () => {
    const r = Settings.safeParse({ ...DEFAULT_SETTINGS, backendUrl: 'http://127.0.0.1:4317', token: 'abcdefghijkl', fallbackProvider: 'anthropic' });
    expect(r.success).toBe(true);
  });

  it.each(['http://localhost:4317', 'https://127.0.0.1:4317', 'http://127.0.0.1:4317/', 'http://example.com'])(
    'rejects backend URL %s',
    (backendUrl) => {
      expect(Settings.safeParse({ ...DEFAULT_SETTINGS, token: 'abcdefghijkl', backendUrl }).success).toBe(false);
    },
  );

  it('rejects a short or empty token', () => {
    expect(Settings.safeParse({ ...DEFAULT_SETTINGS, token: '' }).success).toBe(false);
    expect(Settings.safeParse({ ...DEFAULT_SETTINGS, token: 'short' }).success).toBe(false);
  });
});

describe('HealthResponse schema', () => {
  it('accepts nulls for missing tools', () => {
    expect(HealthResponse.safeParse({ ok: true, version: '0.1.0', playwright: null, claudeCli: null }).success).toBe(true);
  });

  it('checks the Gemma limits', () => {
    const ok = { ...DEFAULT_SETTINGS, token: 'abcdefghijkl' };
    expect(Settings.safeParse(ok).success).toBe(true);
    expect(DEFAULT_SETTINGS.gemmaContextTokens).toBe(8192);
    expect(DEFAULT_SETTINGS.gemmaTemperature).toBeNull();
    expect(Settings.safeParse({ ...ok, gemmaTemperature: 0 }).success).toBe(true);
    expect(Settings.safeParse({ ...ok, gemmaTemperature: 2.5 }).success).toBe(false);
    expect(Settings.safeParse({ ...ok, gemmaContextTokens: 1000 }).success).toBe(false);
    expect(Settings.safeParse({ ...ok, gemmaContextTokens: Number.NaN }).success).toBe(false);
    const r = Settings.safeParse({ ...ok, gemmaContextTokens: 4096, gemmaMaxOutputTokens: 4096 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['gemmaMaxOutputTokens']);
  });
});
