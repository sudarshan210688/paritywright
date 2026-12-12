import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FromWorker } from '../src/sidepanel/llm/protocol';

/** Fake Worker: records what the panel sends and lets the test reply in any order. */
class FakeWorker {
  static last: FakeWorker | null = null;
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: Array<{ type: string; reqId: number }> = [];
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(m: { type: string; reqId: number }) {
    this.sent.push(m);
  }
  reply(m: FromWorker) {
    this.onmessage?.({ data: m } as MessageEvent<FromWorker>);
  }
  terminate() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function client() {
  vi.stubGlobal('Worker', FakeWorker);
  const { GemmaClient } = await import('../src/sidepanel/llm/engine');
  return new GemmaClient();
}

describe('Gemma card state', () => {
  it('stays Ready when a cache progress message arrives after the model loaded', async () => {
    const g = await client();
    const loading = g.load(8192);
    const w = FakeWorker.last!;
    const reqId = w.sent[0]!.reqId;
    w.reply({ type: 'progress', reqId, model: 'gemma-4-E4B', phase: 'cache', loaded: 10, total: 100 });
    expect(g.state).toMatchObject({ kind: 'loading', phase: 'cache' });
    w.reply({ type: 'loaded', reqId, model: 'gemma-4-E4B', backend: 'gpu', loadMs: 900, tried: [] });
    expect(await loading).toBe(true);
    w.reply({ type: 'progress', reqId, model: 'gemma-4-E4B', phase: 'cache', loaded: 100, total: 100 });
    expect(g.state).toMatchObject({ kind: 'ready', model: 'gemma-4-E4B', backend: 'gpu' });
  });

  it('shows progress while the load is still running', async () => {
    const g = await client();
    void g.load(8192);
    const w = FakeWorker.last!;
    w.reply({ type: 'progress', reqId: w.sent[0]!.reqId, model: 'gemma-4-E4B', phase: 'download', loaded: 5, total: 50 });
    expect(g.state).toMatchObject({ kind: 'loading', phase: 'download', loaded: 5, total: 50 });
  });
});
