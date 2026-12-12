/** Messages between the side panel and the Gemma worker. */
import type { ModelId } from './registry';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Per-answer generation settings. temperature null = the model's own sampling. */
export interface GenerationConfig {
  maxOutputTokens: number;
  temperature: number | null;
}

export type ToWorker =
  | { type: 'load'; reqId: number; contextTokens: number }
  | { type: 'generate'; reqId: number; messages: ChatMessage[]; config: GenerationConfig }
  | { type: 'cancel' };

export type FromWorker =
  | { type: 'progress'; reqId: number; model: ModelId; phase: 'download' | 'cache' | 'init'; loaded?: number; total?: number }
  | { type: 'loaded'; reqId: number; model: ModelId; backend: 'gpu' | 'cpu'; loadMs: number; tried: string[] }
  | { type: 'result'; reqId: number; text: string; ttftMs: number | null; totalMs: number }
  | { type: 'error'; reqId: number; error: string; tried?: string[] };
