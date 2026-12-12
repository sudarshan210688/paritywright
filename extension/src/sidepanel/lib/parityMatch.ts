/**
 * Parity field helpers: list a read-only tool's result as field = value, pick the field whose value appears in the
 * asserted UI text, and check a chosen path the way the exported parity spec reads it (same rules as PICK in
 * export/common.ts: dotted path with [n], JSON text met on the way is opened).
 */
import type { Session, Step } from '../../shared/types';

export interface ResultField {
  path: string;
  /** The value as the parity spec compares it: String(value). */
  value: string;
}

export type FieldCheck =
  | { state: 'match'; value: string }
  | { state: 'notInText'; value: string }
  | { state: 'missing' }
  | { state: 'noSample' };

const MAX_FIELDS = 200;
const MAX_ITEMS = 3;
const MAX_DEPTH = 6;

function openJson(v: unknown): unknown {
  if (typeof v !== 'string' || !/^[[{]/.test(v.trim())) return v;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return v;
  }
}

/** Every scalar in a tool result as path = value. When structuredContent is there, the content[] copy is skipped. */
export function resultFields(output: unknown): ResultField[] {
  const out: ResultField[] = [];
  const root = openJson(output);
  const skipContent = !!root && typeof root === 'object' && !Array.isArray(root) && 'structuredContent' in root;
  const walk = (v: unknown, path: string, depth: number) => {
    if (out.length >= MAX_FIELDS || depth > MAX_DEPTH) return;
    const val = openJson(v);
    if (Array.isArray(val)) {
      val.slice(0, MAX_ITEMS).forEach((item, i) => walk(item, `${path}[${i}]`, depth + 1));
      return;
    }
    if (val && typeof val === 'object') {
      for (const [k, child] of Object.entries(val)) {
        if (depth === 0 && skipContent && k === 'content') continue;
        walk(child, path ? `${path}.${k}` : k, depth + 1);
      }
      return;
    }
    if (path && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) out.push({ path, value: String(val) });
  };
  walk(root, '', 0);
  return out;
}

/** Reads a path from a tool result exactly as the exported parity spec does. */
export function pickPath(value: unknown, path: string): unknown {
  let cur: unknown = value;
  for (const part of path.match(/[^.[\]]+/g) ?? []) {
    if (typeof cur === 'string') {
      try {
        cur = JSON.parse(cur) as unknown;
      } catch {
        return undefined;
      }
    }
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** True when `value` appears in `text` as a whole word or number (so "1" does not match "10"). */
function inText(value: string, text: string, whole: boolean): boolean {
  const v = norm(value);
  if (!v) return false;
  if (!whole) return norm(text).includes(v);
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(v)}($|[^\\p{L}\\p{N}])`, 'u').test(norm(text));
}

/**
 * The field whose value appears in the asserted text as a whole word or number, or null ("1" never matches "10").
 * Longer values beat shorter ones, structuredContent beats other places; true/false are never picked.
 */
export function bestField(fields: ResultField[], text: string | undefined): ResultField | null {
  if (!text) return null;
  const scored = fields
    .filter((f) => f.value !== 'true' && f.value !== 'false' && norm(f.value).length > 0)
    .map((f) => ({ f, whole: inText(f.value, text, true) }))
    .filter((x) => x.whole)
    .sort(
      (a, b) =>
        b.f.value.length - a.f.value.length ||
        Number(b.f.path.startsWith('structuredContent')) - Number(a.f.path.startsWith('structuredContent')) ||
        a.f.path.length - b.f.path.length,
    );
  return scored[0]?.f ?? null;
}

/** Checks a chosen path against a sample result and the asserted text, as the parity spec will. */
export function checkField(output: unknown, path: string, text: string | undefined): FieldCheck {
  if (output === undefined) return { state: 'noSample' };
  const v = pickPath(output, path.trim());
  if (v === undefined) return { state: 'missing' };
  const value = String(v);
  return text !== undefined && norm(text).includes(norm(value)) ? { state: 'match', value } : { state: 'notInText', value };
}

/** The newest result of this tool in this frame: a call made during the journey, else the sample taken at Stop. */
export function sampleOutput(session: Pick<Session, 'toolCalls' | 'samples'>, tool: string, frameId: number): unknown {
  const call = session.toolCalls.filter((c) => c.tool === tool && c.frameId === frameId && !c.isError).at(-1);
  if (call) return call.output;
  return (session.samples ?? []).find((s) => s.tool === tool && s.frameId === frameId && !s.isError)?.output;
}

/** Parity checks that will fail as set: the path is not in the sample result, or its value is not in the asserted text. */
export function parityProblems(session: Session): Array<{ step: Step; message: string }> {
  const problems: Array<{ step: Step; message: string }> = [];
  for (const pair of session.parityPairs) {
    const step = session.steps.find((s) => s.id === pair.assertStepId);
    if (!step) continue;
    const check = checkField(sampleOutput(session, pair.readTool, step.frameId), pair.resultPath, step.value);
    if (check.state === 'missing') problems.push({ step, message: `${pair.readTool} has no field "${pair.resultPath}"` });
    else if (check.state === 'notInText') problems.push({ step, message: `${pair.readTool} → ${pair.resultPath} is "${check.value}", which is not in the asserted text` });
  }
  return problems;
}
