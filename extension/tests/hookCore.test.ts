// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { HookEvent } from '../src/shared/channel';
import { installHook, toSafe } from '../src/inject/hookCore';

type Tool = { name: string; description?: string; inputSchema?: unknown; annotations?: unknown; execute?: (i: unknown, c: unknown) => unknown };

/** Minimal stand-in for Chrome's ModelContext (document.modelContext). */
function fakeModelContext() {
  const registered = new Map<string, Tool>();
  class ModelContext extends EventTarget {
    registerTool(tool: Tool, options?: { signal?: AbortSignal }) {
      registered.set(tool.name, tool);
      options?.signal?.addEventListener('abort', () => {
        registered.delete(tool.name);
        this.dispatchEvent(new Event('toolchange'));
      });
      this.dispatchEvent(new Event('toolchange'));
      return Promise.resolve();
    }
    async getTools() {
      return [...registered.values()].map((t) => ({ name: t.name, description: t.description ?? '', inputSchema: t.inputSchema, annotations: t.annotations ?? null }));
    }
  }
  const mc = new ModelContext();
  (window as unknown as { ModelContext: unknown }).ModelContext = ModelContext;
  Object.defineProperty(document, 'modelContext', { value: mc, configurable: true });
  return { mc, registered };
}

let events: HookEvent[];

beforeEach(() => {
  events = [];
});

describe('installHook', () => {
  it('reports registrations with normalised annotations and logs calls', async () => {
    const { mc, registered } = fakeModelContext();
    installHook(window, (e) => events.push(e));
    await mc.registerTool({
      name: 'create_cart',
      description: 'Create a cart',
      inputSchema: { type: 'object' },
      annotations: { readOnlyHint: false, consequentialHint: true },
      execute: async (input) => ({ content: [{ type: 'text', text: 'ok' }], input }),
    });
    expect(events[0]).toEqual({
      type: 'tool.registered',
      source: 'hook',
      tool: { name: 'create_cart', description: 'Create a cart', inputSchema: { type: 'object' }, annotations: { readOnly: false, consequential: true } },
    });

    const out = await registered.get('create_cart')!.execute!({ qty: 1 }, {});
    expect(out).toEqual({ content: [{ type: 'text', text: 'ok' }], input: { qty: 1 } });
    const call = events.find((e) => e.type === 'tool.called');
    expect(call).toMatchObject({ type: 'tool.called', tool: 'create_cart', input: { qty: 1 }, isError: false });
  });

  it('logs a thrown error as an error call and rethrows', async () => {
    const { mc, registered } = fakeModelContext();
    installHook(window, (e) => events.push(e));
    await mc.registerTool({ name: 'boom', execute: () => Promise.reject(new Error('nope')) });
    await expect(registered.get('boom')!.execute!({}, {})).rejects.toThrow('nope');
    expect(events.find((e) => e.type === 'tool.called')).toMatchObject({ tool: 'boom', isError: true, output: { error: 'Error: nope' } });
  });

  it('reports unregistration through the AbortSignal', async () => {
    const { mc } = fakeModelContext();
    installHook(window, (e) => events.push(e));
    const ac = new AbortController();
    await mc.registerTool({ name: 'temp', execute: () => 1 }, { signal: ac.signal });
    ac.abort();
    expect(events).toContainEqual({ type: 'tool.unregistered', name: 'temp' });
  });

  it('lists tools registered before the hook with source "listed"', async () => {
    const { mc } = fakeModelContext();
    await mc.registerTool({ name: 'early_tool', description: 'Registered too early', annotations: { readOnlyHint: true } });
    const { refresh } = installHook(window, (e) => events.push(e));
    await refresh();
    expect(events).toContainEqual({
      type: 'tool.registered',
      source: 'listed',
      tool: { name: 'early_tool', description: 'Registered too early', annotations: { readOnly: true } },
    });
  });
});

describe('installHook in a page with iframes', () => {
  it('lists only tools owned by its own window (getTools() also returns same-origin frames)', async () => {
    const { mc } = fakeModelContext();
    const other = {};
    (mc as unknown as { getTools: () => Promise<unknown[]> }).getTools = async () => [
      { name: 'own_tool', description: '', window },
      { name: 'iframe_tool', description: '', window: other },
      { name: 'no_owner', description: '' },
    ];
    const { refresh } = installHook(window, (e) => events.push(e));
    await refresh();
    const listed = events.filter((e) => e.type === 'tool.registered').map((e) => (e as { tool: { name: string } }).tool.name);
    expect(listed).toEqual(['own_tool', 'no_owner']);
  });
});

describe('toSafe', () => {
  it('drops functions, breaks cycles and truncates large values', () => {
    const a: Record<string, unknown> = { f: () => 1, n: 1 };
    a.self = a;
    expect(toSafe(a)).toEqual({ n: 1, self: '[circular]' });
    const big = toSafe({ s: 'x'.repeat(30_000) }) as { truncated: boolean };
    expect(big.truncated).toBe(true);
    expect(toSafe(undefined)).toBeNull();
  });
});
