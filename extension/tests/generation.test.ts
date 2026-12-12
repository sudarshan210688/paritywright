import { describe, expect, it } from 'vitest';
import { sessionConfigFor } from '../src/sidepanel/llm/generation';

describe('Gemma session config', () => {
  it('caps the answer and keeps the model sampling when temperature is empty', () => {
    expect(sessionConfigFor({ maxOutputTokens: 4096, temperature: null })).toEqual({ maxOutputTokens: 4096 });
  });
  it('uses top-k 1 (greedy) for temperature 0', () => {
    expect(sessionConfigFor({ maxOutputTokens: 2048, temperature: 0 })).toEqual({ maxOutputTokens: 2048, samplerParams: { type: 1, k: 1 } });
  });
  it('passes any other temperature through', () => {
    expect(sessionConfigFor({ maxOutputTokens: 2048, temperature: 0.7 })).toEqual({ maxOutputTokens: 2048, samplerParams: { temperature: 0.7 } });
  });
});
