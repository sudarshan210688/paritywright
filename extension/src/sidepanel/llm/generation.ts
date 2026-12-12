import type { SessionConfig } from '@litert-lm/core';
import type { GenerationConfig } from './protocol';

/** LiteRT-LM SamplerType.TOP_K (kept as a value so this module loads without the runtime). */
const TOP_K = 1;

/**
 * LiteRT-LM session settings for one Gemma answer: the output cap, and the temperature when one is set.
 * 0 means "always the most likely token" (top-k 1); empty keeps the model's own sampling.
 */
export function sessionConfigFor(config: GenerationConfig): SessionConfig {
  const sc: SessionConfig = { maxOutputTokens: config.maxOutputTokens };
  if (config.temperature === 0) sc.samplerParams = { type: TOP_K, k: 1 };
  else if (config.temperature !== null) sc.samplerParams = { temperature: config.temperature };
  return sc;
}
