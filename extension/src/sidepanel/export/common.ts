/** Shared helpers for the exporters: literals, locators, step code, secrets. */
import type { Mapping, ParityPair, Session, Step, ToolDef } from '../../shared/types';
import type { Frames } from './frames';

export type Beam = 'ui' | 'webmcp' | 'parity' | 'contract' | 'agent' | 'config';

export interface ExportFile {
  path: string;
  content: string;
  beam: Beam;
}

export const PLAYWRIGHT_VERSION = '1.66.0';
export const AJV_VERSION = '8.20.0';
export const DEVTOOLS_MCP_VERSION = '1.16.0';

/** Single-quoted TS string literal. */
export function lit(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}'`;
}

/** Pretty JSON indented to sit inside generated code. */
export function json(value: unknown, indent: string): string {
  return JSON.stringify(value ?? null, null, 2).replace(/\n/g, `\n${indent}`);
}

/** One line for a code comment (no newlines, no comment terminators). */
export function oneLine(s: string, max = 160): string {
  const t = s.replace(/\s+/g, ' ').replace(/\*\//g, '* /').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function slugify(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return s || 'journey';
}

/** Recorded locators are Playwright code such as getByRole('button', { name: 'Go' }) or locator('#id'); steps in iframes hang off their frame. */
export function pageLocator(step: Step, frames?: Frames): string {
  if (!step.locator) throw new Error(`Step ${step.seq} has no locator.`);
  // Recordings made before the empty-selector fix can hold locator(""): that was a click on the page background.
  const v = /^locator\((""|'')\)$/.test(step.locator.value) ? 'locator("body")' : step.locator.value;
  if (!/^(getBy(Role|Label|Placeholder|Text|TestId)|locator)\(/.test(v)) throw new Error(`Step ${step.seq} has an unexpected locator: ${v}`);
  const root = frames && step.frameId !== 0 ? frames.root(step.frameId) : 'page';
  return `${root}.${v}`;
}

/** The main page's URL when the step happened (a step in an iframe reports the iframe's own URL). */
export function pageUrlOf(session: Session, step: Step, frames: Frames): string {
  if (step.frameId === 0) return step.url;
  const i = session.steps.indexOf(step);
  const lastMain = session.steps.slice(0, Math.max(i, 0)).reverse().find((s) => s.frameId === 0);
  return frames.pageUrl(step.frameId, lastMain?.url ?? session.startUrl);
}

/** Masked fills read their value from an environment variable instead of the file. */
export class Secrets {
  private names = new Map<string, string>();
  nameFor(step: Step): string {
    let n = this.names.get(step.id);
    if (!n) {
      n = `PARITYWRIGHT_SECRET_${this.names.size + 1}`;
      this.names.set(step.id, n);
    }
    return n;
  }
  list(): string[] {
    return [...this.names.values()];
  }
}

export const SECRET = '{{SECRET}}';

const sameUrl = (a: string, b: string) => {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.origin === y.origin && x.pathname === y.pathname && x.search === y.search;
  } catch {
    return a === b;
  }
};
export { sameUrl };

export function stepComment(step: Step): string {
  const what = step.action === 'navigate' ? `${step.navCause ?? 'navigate'} → ${step.url}` : step.locator?.value ?? '';
  return `// ${step.seq}. ${step.action} ${oneLine(what, 140)}`;
}

/** Playwright code for one recorded UI step. `first` is true for the first step of the journey. */
export function uiStepCode(step: Step, secrets: Secrets, first: boolean, frames?: Frames): string[] {
  const lines = [stepComment(step)];
  switch (step.action) {
    case 'navigate':
      if (first || step.navCause === 'start') lines.push('await page.goto(START_URL);');
      else if (step.navCause === 'typed') lines.push(`await page.goto(${lit(step.url)});`);
      else if (step.navCause === 'reload') lines.push('await page.reload();');
      else lines.push(`await expect(page).toHaveURL(${lit(step.url)});`);
      break;
    case 'click':
      lines.push(`await ${pageLocator(step, frames)}.click();`);
      break;
    case 'fill':
      if (step.value === SECRET) {
        const name = secrets.nameFor(step);
        lines.push(`await ${pageLocator(step, frames)}.fill(process.env.${name} ?? '');`);
      } else lines.push(`await ${pageLocator(step, frames)}.fill(${lit(step.value ?? '')});`);
      break;
    case 'selectOption':
      lines.push(`await ${pageLocator(step, frames)}.selectOption({ label: ${lit(step.value ?? '')} });`);
      break;
    case 'check':
      lines.push(`await ${pageLocator(step, frames)}.check();`);
      break;
    case 'uncheck':
      lines.push(`await ${pageLocator(step, frames)}.uncheck();`);
      break;
    case 'press':
      lines.push(`await ${pageLocator(step, frames)}.press(${lit(step.value ?? 'Enter')});`);
      break;
    case 'submit':
      lines.push(`await ${pageLocator(step, frames)}.evaluate((form) => (form as HTMLFormElement).requestSubmit());`);
      break;
    case 'assert':
      // useInnerText: compare the text as shown, the same way the recorder captured it (dropdown options read "1 2 3", not "123").
      lines.push(step.value ? `await expect(${pageLocator(step, frames)}).toContainText(${lit(step.value)}, { useInnerText: true });` : `await expect(${pageLocator(step, frames)}).toBeVisible();`);
      break;
  }
  return lines;
}

export function header(kind: string, session: Session, generatedAt: Date, extra: string[] = []): string {
  return [
    '/**',
    ` * ${kind} — ${oneLine(session.name)}`,
    ` * Generated by ParityWright from a recording of ${oneLine(session.startUrl)} on ${generatedAt.toISOString().slice(0, 10)}.`,
    ...extra.map((l) => ` * ${oneLine(l, 200)}`),
    ' */',
  ].join('\n');
}

/** Confirmed mappings that call a tool, in step order. */
export function confirmedCalls(session: Session): Array<{ step: Step; mapping: Mapping; tool: ToolDef | undefined }> {
  const byStep = new Map(session.mappings.map((m) => [m.stepId, m]));
  return session.steps
    .map((step) => ({ step, mapping: byStep.get(step.id) }))
    .filter((x): x is { step: Step; mapping: Mapping } => !!x.mapping && x.mapping.confirmed && x.mapping.tool !== null && x.step.action !== 'assert')
    .map((x) => ({ ...x, tool: session.tools.find((t) => t.name === x.mapping.tool && t.frameId === x.step.frameId) }));
}

/** True when the tool's input schema has no required properties (safe to call with {}). */
export function needsNoInput(tool: ToolDef): boolean {
  const s = tool.inputSchema as { required?: unknown } | undefined;
  return !s || !Array.isArray(s.required) || s.required.length === 0;
}

/** Read-only tool used to read state back at the end of the WebMCP spec, with the frame it lives in. */
export function readBackTool(session: Session): { name: string; frameId: number } | null {
  const pair = session.parityPairs[0] as ParityPair | undefined;
  if (pair) {
    const step = session.steps.find((s) => s.id === pair.assertStepId);
    return { name: pair.readTool, frameId: step?.frameId ?? 0 };
  }
  const t = session.tools.find((x) => x.frameId === 0 && x.annotations?.readOnly && needsNoInput(x));
  return t ? { name: t.name, frameId: 0 } : null;
}

/** Helpers pasted into the generated specs. */
export const IS_ERROR = `/** A WebMCP result signals failure with isError: true. */
function isError(result: unknown): boolean {
  return !!result && typeof result === 'object' && (result as { isError?: unknown }).isError === true;
}`;

export const PICK = `/** Reads a dotted path (a.b[0].c) from a tool result; JSON text met on the way (e.g. content[0].text) is parsed. */
function pick(value: unknown, path: string): unknown {
  let cur: unknown = value;
  for (const part of path.match(/[^.[\\]]+/g) ?? []) {
    if (typeof cur === 'string') {
      try {
        cur = JSON.parse(cur);
      } catch {
        return undefined;
      }
    }
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}`;
