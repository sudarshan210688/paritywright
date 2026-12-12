// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { requiresInput, sampleTargets } from '../src/background/samples';
import { installHook } from '../src/inject/hookCore';
import { linkFromContent, linkFromHook } from '../src/shared/channelLink';
import type { HookEvent } from '../src/shared/channel';
import type { ToolDef } from '../src/shared/types';

const def = (name: string, frameId: number, readOnly: boolean | undefined, inputSchema?: unknown): ToolDef =>
  ({ name, description: '', frameId, source: 'hook', url: '', ...(inputSchema ? { inputSchema } : {}), ...(readOnly !== undefined ? { annotations: { readOnly } } : {}) }) as ToolDef;

describe('sampleTargets', () => {
  it('takes read-only tools that need no input, per frame', () => {
    const targets = sampleTargets([
      def('get_store_info', 0, true),
      def('add_to_cart', 5, false, { required: ['variant_id'] }),
      def('get_cart', 5, true, { type: 'object' }),
      def('get_reviews', 6, true),
      def('search', 0, true, { required: ['q'] }),
      def('no_hint', 0, undefined),
      def('get_cart', 5, true),
    ]);
    expect([...targets.entries()]).toEqual([
      [0, ['get_store_info']],
      [5, ['get_cart']],
      [6, ['get_reviews']],
    ]);
    expect(requiresInput({ required: [] })).toBe(false);
  });
});

describe('hook sample', () => {
  it('runs the page’s own execute with {} and does not log it as a journey call', async () => {
    let calls = 0;
    class ModelContext extends EventTarget {
      registerTool() {
        return Promise.resolve();
      }
    }
    (window as unknown as { ModelContext: unknown }).ModelContext = ModelContext;
    const mc = new ModelContext();
    Object.defineProperty(document, 'modelContext', { value: mc, configurable: true });
    const events: HookEvent[] = [];
    const hook = installHook(window, (e) => events.push(e));
    await (mc as unknown as { registerTool: (t: unknown) => Promise<void> }).registerTool({
      name: 'get_cart',
      annotations: { readOnlyHint: true },
      execute: async (input: unknown) => {
        calls++;
        return { structuredContent: { item_count: 1, input } };
      },
    });
    const out = await hook.sample(['get_cart', 'unknown_tool']);
    expect(calls).toBe(1);
    expect(out[0]).toEqual({ tool: 'get_cart', output: { structuredContent: { item_count: 1, input: {} } }, isError: false });
    expect(out[1]).toMatchObject({ tool: 'unknown_tool', isError: true });
    expect(events.some((e) => e.type === 'tool.called')).toBe(false);
  });
});

describe('channel requests', () => {
  it('carries a request from the content script to the hook on the private node', () => {
    const doc = document.implementation.createHTMLDocument('t');
    const gotByHook: string[] = [];
    linkFromHook(doc, (d) => gotByHook.push(d));
    const link = linkFromContent(doc, () => undefined);
    link.request('{"type":"tools.sample","requestId":"1","tools":["get_cart"]}');
    expect(gotByHook).toEqual(['{"type":"tools.sample","requestId":"1","tools":["get_cart"]}']);
  });
});
