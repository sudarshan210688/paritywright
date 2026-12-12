import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildExport } from '../src/sidepanel/export';
import { buildReport, esc } from '../src/sidepanel/export/report';
import { runTests, specFiles } from '../src/sidepanel/lib/run';
import { DEFAULT_SETTINGS } from '../src/shared/schemas';
import type { Session } from '../src/shared/types';

const session = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/session.embeddedWidgetDemo.json'), 'utf8')) as Session;
const AT = new Date('2026-12-12T09:00:00Z');

const run = {
  ok: false,
  exitCode: 1,
  timedOut: false,
  durationMs: 3300,
  folder: 'D:\\ws\\embedded-widget-demo',
  results: [
    { output: 'ui' as const, file: 'embedded-widget-demo.ui.spec.ts', status: 'passed' as const, durationMs: 300, tests: [{ title: 'journey', status: 'passed' as const, durationMs: 300 }] },
    { output: 'parity' as const, file: 'embedded-widget-demo.parity.spec.ts', status: 'failed' as const, durationMs: 400, tests: [{ title: 'parity', status: 'failed' as const, durationMs: 400 }], error: 'Expected "<b>2</b>"' },
  ],
};
const agent = { status: 'pass' as const, steps: [{ order: 1, tool: 'get_store_info', ok: true, note: 'listed' }], durationMs: 9000, costUsd: 0.0123, folder: 'D:\\ws\\x', finalState: { ok: true } };

describe('buildReport', () => {
  it('is one offline HTML file with the summary, each output, the error, the agent run and the copyright', () => {
    const html = buildReport({
      session,
      slug: 'embedded-widget-demo',
      notes: ['A note'],
      tests: { at: AT.getTime(), selected: run.results.map((r) => r.file), run },
      agent: { at: AT.getTime(), agent },
      generatedAt: AT,
      versions: { chrome: 'Chrome 158', playwright: '1.66.0', claudeCli: '2.1.339', extension: '0.1.0' },
    });
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).not.toMatch(/<script|<link |src="http/);
    expect(html).toContain('1 of 2 passed');
    expect(html).toContain('embedded-widget-demo.parity.spec.ts');
    expect(html).toContain('Expected &quot;&lt;b&gt;2&lt;/b&gt;&quot;');
    expect(html).toContain('Agent run · Chrome DevTools MCP');
    expect(html).toContain('$0.0123');
    expect(html).toContain('Chrome 158');
    expect(html).toContain('© 2026 Sudarshan Ramanujam. MIT License.');
    expect(html).toContain('<details open>');
  });

  it('says there is no run yet when nothing has run', () => {
    expect(buildReport({ session, slug: 's', notes: [], generatedAt: AT })).toContain('No run yet');
  });

  it('escapes HTML', () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('export notes by tab', () => {
  it('puts the iframe agent-plan note on the Agent tab only', () => {
    const b = buildExport(session, AT);
    const n = b.notes.find((x) => x.text.includes('left out of the agent plan'));
    expect(n?.area).toBe('agent');
    expect(b.warnings).toEqual(b.notes.map((x) => x.text));
  });
});

describe('runTests', () => {
  it('sends only the chosen spec files', async () => {
    const b = buildExport(session, AT);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ...run, results: [] }), { status: 200 }));
    await runTests({ ...DEFAULT_SETTINGS, token: 'abcdefghijkl' }, b, [specFiles(b)[0]!], fetchImpl as unknown as typeof fetch);
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as { only?: string[] };
    expect(body.only).toEqual(['embedded-widget-demo.ui.spec.ts']);
  });
});
