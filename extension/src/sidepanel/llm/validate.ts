import { ModelOutput, type ModelMapping } from '../../shared/schemas';
import type { Step, ToolDef } from '../../shared/types';

export type ValidationResult = { ok: true; mappings: ModelMapping[] } | { ok: false; error: string };

/** Pulls the JSON object out of a model reply, tolerating ```json fences or stray text around it. */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object found in the reply.');
  return JSON.parse(text.slice(start, end + 1)) as unknown;
}

/**
 * Checks a model's mappings against the chunk it was asked about (§5.5.4):
 * schema, every step id exactly once, every tool in the registry and in the same frame.
 * Small slips are corrected (order, input on a null tool, a foldedInto to an unknown step, a tool on an assert step).
 */
export function validateMappings(raw: unknown, steps: Step[], tools: ToolDef[]): ValidationResult {
  const parsed = ModelOutput.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `Output does not match the schema at ${issue?.path.join('.') || '(root)'}: ${issue?.message ?? 'invalid'}` };
  }
  const byId = new Map(steps.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const errors: string[] = [];
  for (const m of parsed.data.mappings) {
    if (!byId.has(m.stepId)) errors.push(`Unknown stepId "${m.stepId}".`);
    else if (seen.has(m.stepId)) errors.push(`stepId "${m.stepId}" appears more than once.`);
    seen.add(m.stepId);
  }
  const missing = steps.filter((s) => !seen.has(s.id)).map((s) => s.id);
  if (missing.length) errors.push(`Missing step ids: ${missing.join(', ')}.`);

  for (const m of parsed.data.mappings) {
    if (m.tool === null) continue;
    const step = byId.get(m.stepId);
    if (step?.action === 'assert') continue; // corrected below: asserts never call a tool
    const tool = tools.find((t) => t.name === m.tool && (!step || t.frameId === step.frameId));
    if (!tool) errors.push(`Tool "${m.tool}" for step "${m.stepId}" is not in <tools> for that frame.`);
  }
  if (errors.length) return { ok: false, error: errors.slice(0, 5).join(' ') };

  const order = new Map(steps.map((s, i) => [s.id, i]));
  const mappings = [...parsed.data.mappings]
    .sort((a, b) => order.get(a.stepId)! - order.get(b.stepId)!)
    .map((m) => {
      const fixed: ModelMapping = { ...m };
      if (byId.get(fixed.stepId)?.action === 'assert' && fixed.tool !== null) {
        fixed.tool = null;
        fixed.reason = `Assert steps check the page and never call a tool. ${fixed.reason}`.slice(0, 400);
      }
      if (fixed.tool === null) fixed.input = null;
      if (fixed.tool === null) delete fixed.missing;
      if (fixed.foldedInto && !byId.has(fixed.foldedInto)) delete fixed.foldedInto;
      if (fixed.missing && fixed.missing.length === 0) delete fixed.missing;
      return fixed;
    });
  return { ok: true, mappings };
}
