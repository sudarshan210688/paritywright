/**
 * Which tools are sampled after Stop: read-only tools (readOnlyHint) that need no input. Running them once with {}
 * changes nothing on the page and gives the parity field picker and the contract a real result to work from.
 */
import type { ToolDef } from '../shared/types';

/** True when the input schema lists required properties (so {} would not be a valid call). */
export function requiresInput(schema: unknown): boolean {
  if (!schema || typeof schema !== 'object') return false;
  const required = (schema as { required?: unknown }).required;
  return Array.isArray(required) && required.length > 0;
}

/** Tool names to sample, per frame id. A tool seen twice in one frame is sampled once. */
export function sampleTargets(tools: ToolDef[]): Map<number, string[]> {
  const byFrame = new Map<number, string[]>();
  for (const t of tools) {
    if (t.annotations?.readOnly !== true || requiresInput(t.inputSchema)) continue;
    const list = byFrame.get(t.frameId) ?? [];
    if (!list.includes(t.name)) list.push(t.name);
    byFrame.set(t.frameId, list);
  }
  return byFrame;
}
