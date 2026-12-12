import type { HookEvent, HookTool, SampleResult } from '../shared/channel';

type Emit = (e: HookEvent) => void;
type AnyFn = (this: unknown, ...args: unknown[]) => unknown;

const MAX_JSON = 20_000;

/** JSON-safe copy of a value (no cycles, functions or DOM), truncated to 20 kB. */
export function toSafe(value: unknown): unknown {
  if (value === undefined) return null;
  const seen = new WeakSet<object>();
  let text: string;
  try {
    text = JSON.stringify(value, (_k, v: unknown) => {
      if (typeof v === 'function' || typeof v === 'symbol') return undefined;
      if (typeof v === 'bigint') return v.toString();
      if (v && typeof v === 'object') {
        if (seen.has(v)) return '[circular]';
        seen.add(v);
        if (typeof Node !== 'undefined' && v instanceof Node) return `[${v.nodeName}]`;
      }
      return v;
    });
  } catch {
    return { unserializable: String(value) };
  }
  if (text === undefined) return null;
  if (text.length > MAX_JSON) return { truncated: true, preview: text.slice(0, MAX_JSON) };
  return JSON.parse(text) as unknown;
}

function bool(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}

/** Normalises a page tool (or a Tool object from getTools()) into what ParityWright stores. */
export function toHookTool(tool: Record<string, unknown>): HookTool {
  let schema: unknown = tool.inputSchema;
  if (typeof schema === 'string') {
    try {
      schema = JSON.parse(schema) as unknown;
    } catch {
      /* keep the string */
    }
  }
  const a = (tool.annotations && typeof tool.annotations === 'object' ? tool.annotations : {}) as Record<string, unknown>;
  const annotations = {
    readOnly: bool(a.readOnlyHint) ?? bool(a.readOnly),
    untrustedContent: bool(a.untrustedContentHint) ?? bool(a.untrustedContent),
    consequential: bool(a.consequentialHint) ?? bool(a.consequential),
  };
  const hasAnnotations = Object.values(annotations).some((v) => v !== undefined);
  return {
    name: String(tool.name),
    description: typeof tool.description === 'string' ? tool.description : '',
    ...(schema !== undefined && schema !== null ? { inputSchema: toSafe(schema) } : {}),
    ...(hasAnnotations ? { annotations: JSON.parse(JSON.stringify(annotations)) as HookTool['annotations'] } : {}),
  };
}

/**
 * Wraps WebMCP registration so every tool definition and every tool call is reported through `emit`.
 * Patches ModelContext.prototype (document.modelContext) and, for older builds, navigator.modelContext.
 * Tools registered before the hook loaded, and declarative form tools, are found with getTools()
 * (or modelContextTesting.listTools()) and reported with source "listed".
 */
/** How long one sample call may take before it is reported as an error. */
export const SAMPLE_TIMEOUT_MS = 4_000;

export function installHook(
  win: Window & typeof globalThis,
  emit: Emit,
): { refresh: () => Promise<void>; sample: (names: string[]) => Promise<SampleResult[]> } {
  const known = new Map<string, 'hook' | 'listed'>();
  /** The page's own execute for each hooked tool: samples call it directly, so they are not logged as journey calls. */
  const originals = new Map<string, { exec: AnyFn; tool: Record<string, unknown> }>();

  const wrapTool = (tool: Record<string, unknown>, options?: { signal?: AbortSignal }): Record<string, unknown> => {
    if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string') return tool;
    const def = toHookTool(tool);
    known.set(def.name, 'hook');
    emit({ type: 'tool.registered', tool: def, source: 'hook' });
    options?.signal?.addEventListener(
      'abort',
      () => {
        known.delete(def.name);
        originals.delete(def.name);
        emit({ type: 'tool.unregistered', name: def.name });
      },
      { once: true },
    );
    const exec = tool.execute;
    if (typeof exec !== 'function') return tool;
    originals.set(def.name, { exec: exec as AnyFn, tool });
    const wrapped = async function (this: unknown, input: unknown, client: unknown) {
      try {
        const out = await (exec as AnyFn).call(this, input, client);
        const isError = !!(out && typeof out === 'object' && (out as { isError?: unknown }).isError === true);
        emit({ type: 'tool.called', tool: def.name, input: toSafe(input), output: toSafe(out), isError, ts: Date.now() });
        return out;
      } catch (err) {
        emit({ type: 'tool.called', tool: def.name, input: toSafe(input), output: { error: String(err) }, isError: true, ts: Date.now() });
        throw err;
      }
    };
    return { ...tool, execute: wrapped };
  };

  const wrapRegister = (orig: AnyFn): AnyFn =>
    function (this: unknown, tool: unknown, options: unknown) {
      let next = tool;
      try {
        next = wrapTool(tool as Record<string, unknown>, options as { signal?: AbortSignal } | undefined);
      } catch {
        /* never break the page */
      }
      return orig.call(this, next, options);
    };

  const wrapProvide = (orig: AnyFn): AnyFn =>
    function (this: unknown, ctx: unknown) {
      let next = ctx;
      try {
        const c = ctx as { tools?: unknown };
        if (c && Array.isArray(c.tools)) next = { ...c, tools: c.tools.map((t) => wrapTool(t as Record<string, unknown>)) };
      } catch {
        /* never break the page */
      }
      return orig.call(this, next);
    };

  const MC = (win as unknown as { ModelContext?: { prototype: Record<string, unknown> } }).ModelContext;
  const proto = MC?.prototype;
  if (proto && typeof proto.registerTool === 'function') proto.registerTool = wrapRegister(proto.registerTool as AnyFn);
  if (proto && typeof proto.provideContext === 'function') proto.provideContext = wrapProvide(proto.provideContext as AnyFn);

  const navMc = (win.navigator as unknown as { modelContext?: Record<string, unknown> }).modelContext;
  if (navMc && !(proto && Object.getPrototypeOf(navMc) === proto)) {
    if (typeof navMc.registerTool === 'function') navMc.registerTool = wrapRegister(navMc.registerTool as AnyFn);
    if (typeof navMc.provideContext === 'function') navMc.provideContext = wrapProvide(navMc.provideContext as AnyFn);
  }

  const listTools = async (): Promise<Record<string, unknown>[] | null> => {
    const docMc = (win.document as unknown as { modelContext?: { getTools?: () => Promise<unknown> } }).modelContext;
    const testing = (win.navigator as unknown as { modelContextTesting?: { listTools?: () => unknown } }).modelContextTesting;
    try {
      if (docMc && typeof docMc.getTools === 'function') return (await docMc.getTools()) as Record<string, unknown>[];
      if (testing && typeof testing.listTools === 'function') return (await testing.listTools()) as Record<string, unknown>[];
    } catch {
      /* listing is best effort */
    }
    return null;
  };

  const refresh = async () => {
    const list = await listTools();
    if (!list) return;
    const names = new Set<string>();
    for (const t of list) {
      const name = typeof t.name === 'string' ? t.name : null;
      if (!name) continue;
      // getTools() also returns same-origin tools of other frames in the page; Tool.window names the owner.
      if ('window' in t && t.window && t.window !== win) continue;
      names.add(name);
      if (!known.has(name)) {
        known.set(name, 'listed');
        emit({ type: 'tool.registered', tool: toHookTool(t), source: 'listed' });
      }
    }
    for (const name of [...known.keys()]) {
      if (!names.has(name)) {
        known.delete(name);
        emit({ type: 'tool.unregistered', name });
      }
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), 200);
  };
  const docMc = (win.document as unknown as { modelContext?: EventTarget }).modelContext;
  docMc?.addEventListener?.('toolchange', scheduleRefresh);
  win.addEventListener('DOMContentLoaded', scheduleRefresh, { once: true });
  win.addEventListener('load', scheduleRefresh, { once: true });

  /** A WebMCP client for sample calls: read-only tools should not ask the user anything; if one does, run the callback. */
  const sampleClient = { requestUserInteraction: async (cb: () => unknown) => cb() };

  const withTimeout = <T>(p: Promise<T>, name: string): Promise<T> =>
    Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${name} took longer than ${SAMPLE_TIMEOUT_MS} ms`)), SAMPLE_TIMEOUT_MS))]);

  /** Runs each named tool once with {} and returns the results. Not reported as tool calls. */
  const sample = async (names: string[]): Promise<SampleResult[]> => {
    const out: SampleResult[] = [];
    for (const name of names) {
      try {
        const own = originals.get(name);
        let result: unknown;
        if (own) {
          result = await withTimeout(Promise.resolve(own.exec.call(own.tool, {}, sampleClient)), name);
        } else {
          // A listed tool (registered before the hook, or declarative): run it through the browser.
          const docMc = (win.document as unknown as { modelContext?: { getTools?: () => Promise<unknown>; executeTool?: (t: unknown, i: unknown) => Promise<unknown> } }).modelContext;
          const list = ((await docMc?.getTools?.()) ?? []) as Record<string, unknown>[];
          const t = list.find((x) => x.name === name && !('window' in x && x.window && x.window !== win));
          if (!t || typeof docMc?.executeTool !== 'function') throw new Error(`${name} cannot be run from here`);
          result = await withTimeout(docMc.executeTool(t, {}), name);
        }
        const isError = !!(result && typeof result === 'object' && (result as { isError?: unknown }).isError === true);
        out.push({ tool: name, output: toSafe(result), isError });
      } catch (err) {
        out.push({ tool: name, output: { error: String(err) }, isError: true });
      }
    }
    return out;
  };

  return { refresh, sample };
}
