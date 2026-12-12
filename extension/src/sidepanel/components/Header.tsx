import type { BackendState } from '../lib/useBackendStatus';
import { Logo } from './Logo';
import { StatusChip } from './StatusChip';

export function Header({
  backend,
  inSettings,
  onToggleSettings,
}: {
  backend: BackendState;
  inSettings: boolean;
  onToggleSettings: () => void;
}) {
  return (
    <>
      <header className="flex items-center gap-2.5 bg-ink px-3.5 py-3 text-white">
        <Logo />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="m-0 text-base font-bold tracking-[0.2px]">ParityWright</h1>
          <span className="text-[11px] text-on-ink-muted">One journey. UI and tools, checked together.</span>
        </div>
        <StatusChip state={backend} />
        <button
          type="button"
          aria-label={inSettings ? 'Close settings' : 'Open settings'}
          aria-pressed={inSettings}
          onClick={onToggleSettings}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-white hover:bg-ink-soft"
        >
          {inSettings ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
          )}
        </button>
      </header>
      <div className="spectrum-line" aria-hidden="true" />
    </>
  );
}
