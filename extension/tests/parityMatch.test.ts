import { describe, expect, it } from 'vitest';
import { bestField, checkField, parityProblems, pickPath, resultFields, sampleOutput } from '../src/sidepanel/lib/parityMatch';
import type { Session } from '../src/shared/types';

const ok = (data: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
const cart = ok({ item_count: 1, lines: [{ variant_id: 'nova-x1-128', quantity: 1 }] });
const reviews = ok({ count: 2, average: 4.5, reviews: [{ author: 'Asha', stars: 5 }, { author: 'Ravi', stars: 4 }] });

describe('resultFields', () => {
  it('lists structuredContent scalars and skips the content[] copy', () => {
    const fields = resultFields(cart);
    expect(fields).toEqual([
      { path: 'structuredContent.item_count', value: '1' },
      { path: 'structuredContent.lines[0].variant_id', value: 'nova-x1-128' },
      { path: 'structuredContent.lines[0].quantity', value: '1' },
    ]);
  });

  it('opens JSON text when there is no structuredContent', () => {
    expect(resultFields({ content: [{ type: 'text', text: '{"total":3}' }] })).toEqual([
      { path: 'content[0].type', value: 'text' },
      { path: 'content[0].text.total', value: '3' },
    ]);
  });
});

describe('bestField', () => {
  it('picks item_count for "Items in cart: 1"', () => {
    expect(bestField(resultFields(cart), 'Items in cart: 1')?.path).toBe('structuredContent.item_count');
  });

  it('picks the author for "Asha: 5 stars" (longer value beats a bare number)', () => {
    expect(bestField(resultFields(reviews), 'Asha: 5 stars')?.path).toBe('structuredContent.reviews[0].author');
  });

  it('does not match 1 inside 10', () => {
    expect(bestField(resultFields(ok({ item_count: 1 })), 'Items in cart: 10')).toBeNull();
  });

  it('returns null when nothing is in the text', () => {
    expect(bestField(resultFields(cart), 'Your bag is empty')).toBeNull();
  });
});

describe('checkField', () => {
  it('matches, warns, and finds missing paths the way the parity spec reads them', () => {
    expect(checkField(cart, 'structuredContent.item_count', 'Items in cart: 1')).toEqual({ state: 'match', value: '1' });
    expect(checkField(cart, 'structuredContent.item_count', 'Items in cart: 3')).toEqual({ state: 'notInText', value: '1' });
    expect(checkField(cart, '1', 'Items in cart: 1')).toEqual({ state: 'missing' });
    expect(checkField(undefined, 'structuredContent.item_count', 'x')).toEqual({ state: 'noSample' });
    expect(pickPath(cart, 'content[0].text.item_count')).toBe(1);
  });
});

describe('sampleOutput and parityProblems', () => {
  const base = {
    toolCalls: [],
    samples: [{ tool: 'get_cart', frameId: 5, output: cart, isError: false, ts: 1 }],
  } as unknown as Session;

  it('uses the sample taken at Stop when the journey never called the tool', () => {
    expect(sampleOutput(base, 'get_cart', 5)).toEqual(cart);
    expect(sampleOutput(base, 'get_cart', 0)).toBeUndefined();
  });

  it('reports a parity check whose path is a value, not a field', () => {
    const session = {
      ...base,
      steps: [{ id: 'a', seq: 4, frameId: 5, action: 'assert', value: 'Items in cart: 1', url: '', ts: 0 }],
      parityPairs: [{ assertStepId: 'a', readTool: 'get_cart', resultPath: '1' }],
    } as unknown as Session;
    expect(parityProblems(session)).toEqual([{ step: session.steps[0], message: 'get_cart has no field "1"' }]);
    session.parityPairs[0]!.resultPath = 'structuredContent.item_count';
    expect(parityProblems(session)).toEqual([]);
  });
});
