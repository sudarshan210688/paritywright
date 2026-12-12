import { AgentResponse, RunResponse, type Settings } from '../../shared/schemas';
import type { ExportBundle } from '../export';

export type Outcome<T> = { ok: true; data: T } | { ok: false; error: string; log?: string };

async function post<T>(
  settings: Settings,
  path: string,
  bundle: ExportBundle,
  schema: { safeParse: (v: unknown) => { success: boolean; data?: T } },
  fetchImpl: typeof fetch,
  extra: Record<string, unknown> = {},
): Promise<Outcome<T>> {
  if (!settings.token) return { ok: false, error: 'Set the backend token in Settings first.' };
  let res: Response;
  try {
    res = await fetchImpl(`${settings.backendUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-token': settings.token },
      body: JSON.stringify({ journey: bundle.slug, files: bundle.files.map((f) => ({ path: f.path, content: f.content })), ...extra }),
    });
  } catch {
    return { ok: false, error: 'Backend offline. Start it with npm run dev:backend.' };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    return {
      ok: false,
      error: typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`,
      ...(typeof body?.log === 'string' ? { log: body.log } : typeof body?.raw === 'string' ? { log: body.raw } : {}),
    };
  }
  const parsed = schema.safeParse(body);
  return parsed.success ? { ok: true, data: parsed.data as T } : { ok: false, error: `Unexpected ${path} response.` };
}

/** Writes the export to WORKSPACE_DIR/<journey>/ and runs Playwright there: the chosen spec files, or all of them. */
export const runTests = (settings: Settings, bundle: ExportBundle, only?: string[], fetchImpl: typeof fetch = fetch) =>
  post<RunResponse>(settings, '/run', bundle, RunResponse, fetchImpl, only ? { only } : {});

/** Spec files in the export, in export order (UI, WebMCP, parity, contract). */
export const specFiles = (bundle: ExportBundle) => bundle.files.filter((f) => f.path.endsWith('.spec.ts')).map((f) => f.path);

/** Writes the export and has Claude Code replay the journey through Chrome DevTools MCP. */
export const agentRun = (settings: Settings, bundle: ExportBundle, fetchImpl: typeof fetch = fetch) => post<AgentResponse>(settings, '/agent-run', bundle, AgentResponse, fetchImpl);
