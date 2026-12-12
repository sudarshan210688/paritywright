/// <reference lib="webworker" />
/**
 * Gemma worker (classic worker, built as IIFE so the runtime loader's importScripts() works).
 * Loads the LiteRT-LM WASM runtime bundled in the extension (MV3: no remote code), streams the model
 * from the Cache Storage model cache, and answers chat requests.
 */
import { Backend, Engine, loadLiteRtLm, type Conversation } from '@litert-lm/core';
import { sessionConfigFor } from './generation';
import { openModelStream } from './modelCache';
import { getModel, LOAD_CHAIN, modelUrl, type ModelId } from './registry';
import type { ChatMessage, FromWorker, GenerationConfig, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope & { Module?: { locateFile: (path: string) => string } };

const WASM_BASE = new URL('/wasm/', self.location.origin).href;
const RUNTIME_JS = `${WASM_BASE}litertlm_wasm_internal.js`;
const LOAD_TIMEOUT_MS = 180_000;
let runtime: Promise<unknown> | null = null;
let engine: Engine | null = null;
let loaded: { model: ModelId; backend: 'gpu' | 'cpu' } | null = null;
/** Context window the engine was created with; a different value needs a new engine. */
let loadedContext = 0;
let active: Conversation | null = null;

const post = (m: FromWorker) => self.postMessage(m);

function ensureRuntime(): Promise<unknown> {
  // The glue resolves .wasm next to the worker script by default; point it at the bundled wasm/ folder.
  self.Module = { locateFile: (path: string) => `${WASM_BASE}${path}` };
  const p =
    runtime ??
    loadLiteRtLm(RUNTIME_JS).catch((e: unknown) => {
      runtime = null;
      throw e;
    });
  runtime = p;
  return p;
}

async function hasWebGpu(): Promise<boolean> {
  const gpu = (self.navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out after ${Math.round(ms / 1000)} s`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e: unknown) => (clearTimeout(t), reject(e)),
    );
  });
}

async function load(reqId: number, contextTokens: number): Promise<void> {
  if (engine && loaded && loadedContext === contextTokens) {
    post({ type: 'loaded', reqId, ...loaded, loadMs: 0, tried: [] });
    return;
  }
  if (engine) {
    // Context window changed in Settings: the engine is rebuilt (the model stays in the browser cache).
    await engine.delete().catch(() => undefined);
    engine = null;
    loaded = null;
  }
  const tried: string[] = [];
  try {
    await ensureRuntime();
  } catch (e) {
    post({ type: 'error', reqId, error: `LiteRT-LM runtime failed to load: ${(e as Error).message}`, tried });
    return;
  }
  const webgpu = await hasWebGpu();
  for (const step of LOAD_CHAIN) {
    if (step.backend === 'gpu' && !webgpu) {
      tried.push(`${step.model} on WebGPU: no WebGPU adapter`);
      continue;
    }
    if (step.backend === 'cpu' && webgpu) continue; // CPU only when there is no WebGPU at all
    const m = getModel(step.model);
    const t0 = performance.now();
    try {
      const stream = await openModelStream(modelUrl(m), (p) => post({ type: 'progress', reqId, model: m.id, ...p }));
      post({ type: 'progress', reqId, model: m.id, phase: 'init' });
      engine = await withTimeout(
        Engine.create({
          model: stream,
          backend: step.backend === 'gpu' ? Backend.GPU : Backend.CPU,
          mainExecutorSettings: { maxNumTokens: contextTokens },
        }),
        LOAD_TIMEOUT_MS,
        `${m.label} load`,
      );
      loaded = { model: m.id, backend: step.backend };
      loadedContext = contextTokens;
      post({ type: 'loaded', reqId, ...loaded, loadMs: Math.round(performance.now() - t0), tried });
      return;
    } catch (e) {
      tried.push(`${m.id} on ${step.backend === 'gpu' ? 'WebGPU' : 'CPU'}: ${(e as Error).message}`);
    }
  }
  post({ type: 'error', reqId, error: 'No Gemma model could be loaded.', tried });
}

function textOf(chunk: { content?: unknown }): string {
  const c = chunk.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p) => (p && typeof p === 'object' && (p as { type?: string }).type === 'text' ? String((p as { text?: unknown }).text ?? '') : '')).join('');
  return '';
}

async function generate(reqId: number, messages: ChatMessage[], config: GenerationConfig): Promise<void> {
  if (!engine) {
    post({ type: 'error', reqId, error: 'Model not loaded.' });
    return;
  }
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user') {
    post({ type: 'error', reqId, error: 'The last message must be a user message.' });
    return;
  }
  const t0 = performance.now();
  let ttft: number | null = null;
  let text = '';
  try {
    active = await engine.createConversation({
      sessionConfig: sessionConfigFor(config),
      preface: { messages: messages.slice(0, -1).map((m) => ({ role: m.role, content: m.content })) },
    });
    for await (const chunk of active.sendMessageStreaming(last.content)) {
      if (ttft === null) ttft = Math.round(performance.now() - t0);
      text += textOf(chunk as { content?: unknown });
    }
    post({ type: 'result', reqId, text, ttftMs: ttft, totalMs: Math.round(performance.now() - t0) });
  } catch (e) {
    post({ type: 'error', reqId, error: (e as Error).message });
  } finally {
    const c = active;
    active = null;
    await c?.delete().catch(() => undefined);
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'load') void load(m.reqId, m.contextTokens);
  else if (m.type === 'generate') void generate(m.reqId, m.messages, m.config);
  else if (m.type === 'cancel') active?.cancel();
};
