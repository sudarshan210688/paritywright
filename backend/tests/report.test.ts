import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clean, outputOf, summarise, type PwReport } from '../src/report.js';

const report = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/pw-report.json'), 'utf8')) as PwReport;
const specs = ['fixture-shop.ui.spec.ts', 'fixture-shop.webmcp.spec.ts', 'fixture-shop.parity.spec.ts', 'contract.spec.ts'];

describe('summarise', () => {
  it('gives one passed row per output from a real Playwright 1.66 report', () => {
    const rows = summarise(report, specs);
    expect(rows.map((r) => [r.output, r.status, r.tests.length])).toEqual([
      ['ui', 'passed', 1],
      ['webmcp', 'passed', 2],
      ['parity', 'passed', 1],
      ['contract', 'passed', 7],
    ]);
    expect(rows[1]!.tests.map((t) => t.title)).toEqual([
      'Fixture Shop — WebMCP › the page registers the tools this journey uses',
      'Fixture Shop — WebMCP › the journey works through WebMCP tools',
    ]);
  });

  it('marks a failed test and keeps its error', () => {
    const broken = structuredClone(report);
    const ui = broken.suites!.find((s) => s.file === 'fixture-shop.ui.spec.ts')!;
    const t = ui.specs![0]!.tests![0]!;
    t.status = 'unexpected';
    t.results![0]!.status = 'failed';
    t.results![0]!.error = { message: '\u001b[31mexpect(locator).toContainText\u001b[39m failed' };
    const row = summarise(broken, specs)[0]!;
    expect(row.status).toBe('failed');
    expect(row.error).toBe('expect(locator).toContainText failed');
  });

  it('reports a spec with no results (e.g. a compile error) as failed with the global error', () => {
    const rows = summarise({ suites: [], errors: [{ message: 'SyntaxError: Unexpected token' }] }, ['x.ui.spec.ts']);
    expect(rows[0]).toMatchObject({ status: 'failed', error: 'SyntaxError: Unexpected token' });
  });
});

describe('helpers', () => {
  it('maps file names to outputs', () => {
    expect(outputOf('a.ui.spec.ts')).toBe('ui');
    expect(outputOf('contract.spec.ts')).toBe('contract');
    expect(outputOf('playwright.config.ts')).toBeNull();
  });

  it('strips ANSI colours and trims', () => {
    expect(clean('\u001b[2m x \u001b[22m')).toBe('x');
  });
});
