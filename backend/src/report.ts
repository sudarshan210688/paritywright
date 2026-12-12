/** Turns Playwright's JSON report into one row per exported output. */

export type Output = 'ui' | 'webmcp' | 'parity' | 'contract';

export interface TestRow {
  title: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  error?: string;
}

export interface OutputResult {
  output: Output;
  file: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  tests: TestRow[];
  error?: string;
}

interface PwResult {
  status?: string;
  duration?: number;
  error?: { message?: string };
  errors?: Array<{ message?: string }>;
}
interface PwTest {
  status?: string;
  results?: PwResult[];
}
interface PwSpec {
  title: string;
  file?: string;
  tests?: PwTest[];
}
interface PwSuite {
  title?: string;
  file?: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}
export interface PwReport {
  suites?: PwSuite[];
  errors?: Array<{ message?: string }>;
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
export const clean = (s: string | undefined, max = 600) => (s ?? '').replace(ANSI, '').trim().slice(0, max);

export function outputOf(file: string): Output | null {
  if (file.endsWith('.ui.spec.ts')) return 'ui';
  if (file.endsWith('.webmcp.spec.ts')) return 'webmcp';
  if (file.endsWith('.parity.spec.ts')) return 'parity';
  if (file.endsWith('contract.spec.ts')) return 'contract';
  return null;
}

function collect(suite: PwSuite, file: string, prefix: string[], out: Map<string, TestRow[]>): void {
  const f = suite.file ?? file;
  const names = suite.title && suite.title !== f ? [...prefix, suite.title] : prefix;
  for (const spec of suite.specs ?? []) {
    const rows = out.get(f) ?? [];
    for (const t of spec.tests ?? []) {
      const last = t.results?.[t.results.length - 1];
      const status: TestRow['status'] = t.status === 'skipped' ? 'skipped' : t.status === 'expected' || t.status === 'flaky' ? 'passed' : 'failed';
      const error = clean(last?.error?.message ?? last?.errors?.[0]?.message);
      rows.push({
        title: [...names.filter((n) => !n.endsWith('.ts')), spec.title].join(' › '),
        status,
        durationMs: (t.results ?? []).reduce((n, r) => n + (r.duration ?? 0), 0),
        ...(status === 'failed' && error ? { error } : {}),
      });
    }
    out.set(f, rows);
  }
  for (const s of suite.suites ?? []) collect(s, f, names, out);
}

/** One row per spec file that maps to an output; files in `expected` with no results are reported as failed. */
export function summarise(report: PwReport, expected: string[]): OutputResult[] {
  const byFile = new Map<string, TestRow[]>();
  for (const s of report.suites ?? []) collect(s, s.file ?? s.title ?? '', [], byFile);
  const globalError = clean(report.errors?.map((e) => e.message).join('\n'));
  return expected
    .filter((f) => outputOf(f))
    .map((file) => {
      const tests = byFile.get(file) ?? [];
      const failed = tests.find((t) => t.status === 'failed');
      const status: OutputResult['status'] =
        tests.length === 0 ? 'failed' : failed ? 'failed' : tests.every((t) => t.status === 'skipped') ? 'skipped' : 'passed';
      const error = failed?.error ?? (tests.length === 0 ? globalError || 'No test results for this file.' : undefined);
      return {
        output: outputOf(file)!,
        file,
        status,
        durationMs: tests.reduce((n, t) => n + t.durationMs, 0),
        tests,
        ...(error ? { error } : {}),
      };
    });
}
