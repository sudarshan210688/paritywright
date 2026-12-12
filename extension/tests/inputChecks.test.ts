import { describe, expect, it } from 'vitest';
import { pruneChecks, type InputCheck } from '../src/sidepanel/lib/validation';
import type { Mapping } from '../src/shared/types';

const row = (stepId: string, tool: string | null): Mapping =>
  ({ stepId, tool, input: tool ? {} : null, confidence: 0.9, reason: '', model: 'edited', confirmed: false });

const invalid: InputCheck = { state: 'invalid', errors: [{ path: '/', message: "must have required property 'variant_id'" }] };

describe('pruneChecks', () => {
  it('drops the old schema errors when a row is switched to No tool', () => {
    const prev = new Map<string, InputCheck>([['s4', invalid]]);
    const next = pruneChecks(prev, [row('s4', null)]);
    expect(next.has('s4')).toBe(false);
  });

  it('drops checks for rows that no longer exist', () => {
    const prev = new Map<string, InputCheck>([['gone', invalid], ['s2', { state: 'ok' }]]);
    const next = pruneChecks(prev, [row('s2', 'add_to_cart')]);
    expect([...next.keys()]).toEqual(['s2']);
  });

  it('keeps checks for rows that still call a tool and returns the same map when nothing is stale', () => {
    const prev = new Map<string, InputCheck>([['s2', invalid]]);
    const next = pruneChecks(prev, [row('s2', 'add_to_cart')]);
    expect(next).toBe(prev);
    expect(next.get('s2')).toEqual(invalid);
  });
});
