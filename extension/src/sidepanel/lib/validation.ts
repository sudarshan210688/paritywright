import { useEffect, useRef, useState } from 'react';
import { ValidateResponse, type Settings } from '../../shared/schemas';
import type { Mapping, Session } from '../../shared/types';

export type InputCheck =
  | { state: 'ok' }
  | { state: 'invalid'; errors: Array<{ path: string; message: string }> }
  | { state: 'unchecked'; reason: string };

/** Checks one tool input against the tool's inputSchema via the local backend (Ajv). */
export async function validateInput(settings: Settings, schema: unknown, input: unknown, fetchImpl: typeof fetch = fetch): Promise<InputCheck> {
  if (!schema || typeof schema !== 'object') return { state: 'ok' };
  if (!settings.token) return { state: 'unchecked', reason: 'Set the backend token in Settings to validate inputs.' };
  try {
    const res = await fetchImpl(`${settings.backendUrl}/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-token': settings.token },
      body: JSON.stringify({ schema, input: input ?? {} }),
    });
    const body = (await res.json().catch(() => null)) as unknown;
    if (res.status === 400) return { state: 'invalid', errors: [{ path: '/', message: String((body as { error?: unknown })?.error ?? 'Bad schema') }] };
    if (!res.ok) return { state: 'unchecked', reason: `Backend returned HTTP ${res.status}.` };
    const r = ValidateResponse.parse(body);
    return r.valid ? { state: 'ok' } : { state: 'invalid', errors: r.errors };
  } catch {
    return { state: 'unchecked', reason: 'Backend offline: inputs not validated.' };
  }
}

const keyOf = (m: Mapping) => `${m.tool}|${JSON.stringify(m.input)}`;

/** Drops checks for rows that no longer call a tool (No tool) or no longer exist. Returns `prev` when nothing changed. */
export function pruneChecks(prev: Map<string, InputCheck>, mappings: Mapping[]): Map<string, InputCheck> {
  const calling = new Set(mappings.filter((m) => m.tool !== null).map((m) => m.stepId));
  const stale = [...prev.keys()].filter((id) => !calling.has(id));
  if (stale.length === 0) return prev;
  const next = new Map(prev);
  for (const id of stale) next.delete(id);
  return next;
}

/** Validates every mapping that calls a tool; re-checks a row only when its tool or input changes. */
export function useInputChecks(session: Session | null, settings: Settings | null): Map<string, InputCheck> {
  const [checks, setChecks] = useState(new Map<string, InputCheck>());
  const seen = useRef(new Map<string, string>());

  useEffect(() => {
    if (!session || !settings) return;
    let cancelled = false;
    const todo = session.mappings.filter((m) => m.tool !== null && seen.current.get(m.stepId) !== keyOf(m));
    for (const m of session.mappings) if (m.tool === null) seen.current.delete(m.stepId);
    setChecks((prev) => pruneChecks(prev, session.mappings));
    if (todo.length === 0) return;
    void Promise.all(
      todo.map(async (m) => {
        const step = session.steps.find((s) => s.id === m.stepId);
        const tool = session.tools.find((t) => t.name === m.tool && t.frameId === step?.frameId);
        const check: InputCheck = tool ? await validateInput(settings, tool.inputSchema, m.input) : { state: 'invalid', errors: [{ path: '/', message: `Tool ${m.tool} is not registered.` }] };
        return [m, check] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      setChecks((prev) => {
        const next = new Map(prev);
        for (const [m, c] of results) {
          next.set(m.stepId, c);
          if (c.state !== 'unchecked') seen.current.set(m.stepId, keyOf(m));
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [session, settings]);

  return checks;
}
