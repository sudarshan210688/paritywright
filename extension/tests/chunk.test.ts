import { describe, expect, it } from 'vitest';
import { buildMappingPrompts, chunkSteps } from '../src/sidepanel/llm/prompt';
import type { Session, Step } from '../src/shared/types';

const steps = (n: number): Step[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, seq: i + 1, frameId: 0, action: 'click', url: 'u', ts: i, locator: { strategy: 'css', value: `locator('#b${i}')`, alternates: [] } }));

describe('chunkSteps', () => {
  it('keeps up to 40 steps in one chunk', () => {
    expect(chunkSteps(steps(40))).toHaveLength(1);
  });

  it('splits more than 40 steps into chunks of 25', () => {
    const c = chunkSteps(steps(60));
    expect(c.map((x) => x.length)).toEqual([25, 25, 10]);
    expect(c.flat().map((s) => s.id)).toEqual(steps(60).map((s) => s.id));
  });

  it('gives each chunk only the tool calls made after its own steps (first chunk also gets earlier calls)', () => {
    const s = steps(50);
    const session = {
      id: 'x', name: 'n', startUrl: 'u', tabId: 1, startedAt: 0, status: 'stopped', steps: s, tools: [], mappings: [], parityPairs: [],
      toolCalls: [
        { id: 'c0', tool: 'early', input: {}, output: {}, isError: false, ts: 0, frameId: 0 },
        { id: 'c1', tool: 'in_first', input: {}, output: {}, isError: false, ts: 1, frameId: 0, afterStepId: 's3' },
        { id: 'c2', tool: 'in_second', input: {}, output: {}, isError: false, ts: 2, frameId: 0, afterStepId: 's30' },
      ],
    } as Session;
    const p = buildMappingPrompts(session);
    expect(p).toHaveLength(2);
    expect(p[0]!.user).toContain('"early"');
    expect(p[0]!.user).toContain('"in_first"');
    expect(p[0]!.user).not.toContain('"in_second"');
    expect(p[1]!.user).toContain('"in_second"');
    expect(p[1]!.user).not.toContain('"early"');
  });
});
