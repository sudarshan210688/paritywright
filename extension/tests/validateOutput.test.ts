import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractJson, validateMappings } from '../src/sidepanel/llm/validate';
import type { Session } from '../src/shared/types';

const session = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/session.addToBag.json'), 'utf8')) as Session;
const good = {
  mappings: [
    { stepId: 's1', tool: null, input: null, confidence: 0.95, reason: 'Navigation.' },
    { stepId: 's2', tool: 'get_product', input: { product_id: 'gid://shopify/Product/9100000000001' }, confidence: 0.93, reason: 'Copied.' },
    { stepId: 's3', tool: null, input: null, confidence: 0.9, reason: 'Variant.', foldedInto: 's4' },
    {
      stepId: 's4',
      tool: 'create_cart',
      input: { cart: { line_items: [{ item: { id: 'gid://shopify/ProductVariant/50000000000101' }, quantity: 1 }] } },
      confidence: 0.88,
      reason: 'Add to bag.',
    },
    { stepId: 's5', tool: null, input: null, confidence: 1, reason: 'Assert.' },
  ],
};
const check = (raw: unknown) => validateMappings(raw, session.steps, session.tools);

describe('validateMappings', () => {
  it('accepts a correct answer', () => {
    const r = check(good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.mappings.map((m) => m.tool)).toEqual([null, 'get_product', null, 'create_cart', null]);
  });

  it('turns a tool on an assert step into No tool', () => {
    const r = check({ mappings: good.mappings.map((m) => (m.stepId === 's5' ? { ...m, tool: 'get_cart', input: {} } : m)) });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const s5 = r.mappings.find((m) => m.stepId === 's5')!;
      expect(s5.tool).toBeNull();
      expect(s5.input).toBeNull();
      expect(s5.reason).toContain('never call a tool');
    }
  });

  it('rejects a missing step', () => {
    const r = check({ mappings: good.mappings.filter((m) => m.stepId !== 's3') });
    expect(r).toEqual({ ok: false, error: 'Missing step ids: s3.' });
  });

  it('rejects a duplicate step', () => {
    const r = check({ mappings: [...good.mappings, good.mappings[0]] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('appears more than once');
  });

  it('rejects an unknown step id', () => {
    const r = check({ mappings: [...good.mappings, { ...good.mappings[0]!, stepId: 'zzz' }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Unknown stepId "zzz"');
  });

  it('rejects a tool that is not registered', () => {
    const bad = structuredClone(good);
    bad.mappings[3]!.tool = 'cancel_cart';
    const r = check(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Tool "cancel_cart"');
  });

  it('rejects a tool from another frame', () => {
    const tools = session.tools.map((t) => (t.name === 'create_cart' ? { ...t, frameId: 7 } : t));
    const r = validateMappings(good, session.steps, tools);
    expect(r.ok).toBe(false);
  });

  it('rejects schema violations', () => {
    expect(check({ mappings: [{ ...good.mappings[0], confidence: 2 }] }).ok).toBe(false);
    expect(check({ steps: [] }).ok).toBe(false);
    expect(check([]).ok).toBe(false);
  });

  it('corrects small slips: order, input on a null tool, unknown foldedInto, empty missing', () => {
    const slips = structuredClone(good) as { mappings: Array<Record<string, unknown>> };
    slips.mappings.reverse();
    slips.mappings.find((m) => m.stepId === 's1')!.input = { x: 1 };
    slips.mappings.find((m) => m.stepId === 's3')!.foldedInto = 'nope';
    slips.mappings.find((m) => m.stepId === 's4')!.missing = [];
    const r = check(slips);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mappings.map((m) => m.stepId)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    expect(r.mappings[0]!.input).toBeNull();
    expect(r.mappings[2]!.foldedInto).toBeUndefined();
    expect(r.mappings[3]!.missing).toBeUndefined();
  });
});

describe('extractJson', () => {
  it('reads JSON inside fences or text', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here: {"a":{"b":2}} done')).toEqual({ a: { b: 2 } });
    expect(() => extractJson('no json')).toThrow();
  });
});
