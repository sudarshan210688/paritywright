/** Side-panel client for the Gemma worker. One worker per side panel; the model stays loaded while the panel is open. */
import type { ChatMessage, FromWorker, GenerationConfig } from './protocol';
import type { ModelId } from './registry';

export type GemmaState =
  | { kind: 'idle' }
  | { kind: 'loading'; model?: ModelId; phase?: 'download' | 'cache' | 'init'; loaded?: number; total?: number }
  | { kind: 'ready'; model: ModelId; backend: 'gpu' | 'cpu'; loadMs: number }
  | { kind: 'failed'; error: string; tried: string[] };

export interface ChatResult {
  text: string;
  ttftMs: number | null;
  totalMs: number;
}

type Pending = { resolve: (m: FromWorker) => void };

export class GemmaClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private listeners = new Set<(s: GemmaState) => void>();
  state: GemmaState = { kind: 'idle' };

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url));
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'progress') {
        // A cache read can report its last bytes after the model has loaded: once the load request is answered,
        // late progress must not turn a ready card back into "Reading from cache".
        if (!this.pending.has(m.reqId)) return;
        this.set({ kind: 'loading', model: m.model, phase: m.phase, ...(m.loaded !== undefined ? { loaded: m.loaded } : {}), ...(m.total !== undefined ? { total: m.total } : {}) });
        return;
      }
      this.pending.get(m.reqId)?.resolve(m);
      this.pending.delete(m.reqId);
    };
    this.worker.onerror = (e) => {
      this.set({ kind: 'failed', error: `Gemma worker crashed: ${e.message || 'unknown error'}`, tried: [] });
      for (const p of this.pending.values()) p.resolve({ type: 'error', reqId: -1, error: 'Gemma worker crashed.' });
      this.pending.clear();
      this.worker?.terminate();
      this.worker = null;
    };
    return this.worker;
  }

  private request(build: (reqId: number) => Parameters<Worker['postMessage']>[0]): Promise<FromWorker> {
    const w = this.ensureWorker();
    const reqId = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(reqId, { resolve });
      w.postMessage(build(reqId));
    });
  }

  private set(s: GemmaState): void {
    this.state = s;
    for (const l of this.listeners) l(s);
  }

  subscribe(l: (s: GemmaState) => void): () => void {
    this.listeners.add(l);
    l(this.state);
    return () => this.listeners.delete(l);
  }

  private contextTokens = 0;

  /** Loads E4B → E2B (WebGPU), or E2B on CPU without WebGPU, with this context window. Resolves false if nothing loads. */
  async load(contextTokens: number): Promise<boolean> {
    if (this.state.kind === 'ready' && this.contextTokens === contextTokens) return true;
    this.set({ kind: 'loading' });
    const m = await this.request((reqId) => ({ type: 'load', reqId, contextTokens }));
    if (m.type === 'loaded') this.contextTokens = contextTokens;
    if (m.type === 'loaded') {
      this.set({ kind: 'ready', model: m.model, backend: m.backend, loadMs: m.loadMs });
      return true;
    }
    this.set({ kind: 'failed', error: m.type === 'error' ? m.error : 'Unexpected reply', tried: m.type === 'error' ? m.tried ?? [] : [] });
    return false;
  }

  async chat(messages: ChatMessage[], config: GenerationConfig): Promise<ChatResult> {
    const m = await this.request((reqId) => ({ type: 'generate', reqId, messages, config }));
    if (m.type === 'result') return { text: m.text, ttftMs: m.ttftMs, totalMs: m.totalMs };
    throw new Error(m.type === 'error' ? m.error : 'Unexpected reply from the Gemma worker');
  }

  cancel(): void {
    this.worker?.postMessage({ type: 'cancel' });
  }
}

export const gemma = new GemmaClient();
