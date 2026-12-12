import type { BackendState } from '../lib/useBackendStatus';
import { cn } from '../lib/cn';

const view: Record<BackendState['kind'], { label: string; dot: string; title: string }> = {
  checking: { label: 'Checking', dot: 'bg-on-ink-muted', title: 'Checking the local backend…' },
  ok: { label: 'Backend', dot: 'bg-[#3FB97A]', title: 'Local backend connected' },
  offline: { label: 'Offline', dot: 'bg-[#F07167]', title: 'Local backend not reachable. Start it with npm run dev:backend.' },
  unauthorized: { label: 'Unauthorized', dot: 'bg-[#F07167]', title: 'Token missing or wrong. Set it in Settings.' },
  error: { label: 'Error', dot: 'bg-[#F07167]', title: 'Local backend returned an error.' },
};

/** Header chip showing the local backend state. Live region so screen readers hear changes. */
export function StatusChip({ state }: { state: BackendState }) {
  const v = view[state.kind];
  return (
    <span
      role="status"
      aria-live="polite"
      title={state.kind === 'error' ? `${v.title} ${state.message}` : v.title}
      className="inline-flex items-center gap-1.5 rounded-full bg-ink-soft px-2 py-1 text-[11px] text-[#E5E7F2]"
    >
      <span aria-hidden="true" className={cn('h-[7px] w-[7px] rounded-full', v.dot)} />
      {v.label}
    </span>
  );
}
