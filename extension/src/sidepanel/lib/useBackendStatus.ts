import { useCallback, useEffect, useRef, useState } from 'react';
import { HealthResponse, type Settings } from '../../shared/schemas';

export type BackendState =
  | { kind: 'checking' }
  | { kind: 'ok'; health: HealthResponse }
  | { kind: 'offline' }
  | { kind: 'unauthorized' }
  | { kind: 'error'; message: string };

const POLL_MS = 10_000;
const TIMEOUT_MS = 4_000;

export async function checkBackend(settings: Pick<Settings, 'backendUrl' | 'token'>): Promise<BackendState> {
  if (!settings.token) return { kind: 'unauthorized' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${settings.backendUrl}/health`, {
      headers: { 'x-token': settings.token },
      signal: ctrl.signal,
    });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (!res.ok) return { kind: 'error', message: `HTTP ${res.status}` };
    const parsed = HealthResponse.safeParse(await res.json());
    return parsed.success ? { kind: 'ok', health: parsed.data } : { kind: 'error', message: 'Unexpected /health response' };
  } catch {
    return { kind: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

/** Polls GET /health every 10 s; `refresh()` checks now. */
export function useBackendStatus(settings: Settings | null): { state: BackendState; refresh: () => void } {
  const [state, setState] = useState<BackendState>({ kind: 'checking' });
  const latest = useRef(settings);
  latest.current = settings;

  const refresh = useCallback(() => {
    const s = latest.current;
    if (!s) return;
    void checkBackend(s).then(setState);
  }, []);

  useEffect(() => {
    if (!settings) return;
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [settings, refresh]);

  return { state, refresh };
}
