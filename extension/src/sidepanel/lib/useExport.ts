import { useMemo } from 'react';
import type { Session } from '../../shared/types';
import { buildExport, type ExportBundle } from '../export';

/** The export for the current session, rebuilt when the session changes. */
export function useExportBundle(session: Session | null): { bundle: ExportBundle | null; error: string | null } {
  return useMemo(() => {
    if (!session || session.steps.length === 0) return { bundle: null, error: null };
    try {
      return { bundle: buildExport(session), error: null };
    } catch (e) {
      return { bundle: null, error: (e as Error).message };
    }
  }, [session]);
}
