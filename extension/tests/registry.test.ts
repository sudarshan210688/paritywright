import { describe, expect, it } from 'vitest';
import { getModel, LOAD_CHAIN, modelUrl, UnknownModelError } from '../src/sidepanel/llm/registry';

describe('model registry', () => {
  it('uses explicit -web files on Hugging Face', () => {
    expect(modelUrl(getModel('gemma-4-E4B'))).toBe('https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/gemma-4-E4B-it-web.litertlm');
    expect(modelUrl(getModel('gemma-4-E2B'))).toBe('https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it-web.litertlm');
  });

  it('rejects unknown ids', () => {
    expect(() => getModel('gemma-9000')).toThrow(UnknownModelError);
  });

  it('tries E4B then E2B on WebGPU, then E2B on CPU', () => {
    expect(LOAD_CHAIN).toEqual([
      { model: 'gemma-4-E4B', backend: 'gpu' },
      { model: 'gemma-4-E2B', backend: 'gpu' },
      { model: 'gemma-4-E2B', backend: 'cpu' },
    ]);
  });
});
