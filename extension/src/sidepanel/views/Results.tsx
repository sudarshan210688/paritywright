import { useEffect, useState } from 'react';
import type { AgentResponse, RunResponse } from '../../shared/schemas';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { cn } from '../lib/cn';

export const BEAM: Record<RunResponse['results'][number]['output'], { name: string; dot: string; text: string }> = {
  ui: { name: 'UI spec', dot: 'bg-beam-ui', text: 'text-beam-ui' },
  webmcp: { name: 'WebMCP spec', dot: 'bg-beam-webmcp', text: 'text-beam-webmcp' },
  parity: { name: 'Parity spec', dot: 'bg-beam-parity', text: 'text-beam-parity' },
  contract: { name: 'Contract', dot: 'bg-beam-contract', text: 'text-beam-contract' },
};

export const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
export const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Banner({ ok, children, right }: { ok: boolean; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div role="status" className={cn('flex items-center gap-2 rounded-[10px] px-3 py-2.5', ok ? 'bg-pass-tint text-[#1F5A38]' : 'bg-fail-tint text-fail')}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        {ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />}
      </svg>
      <span className="flex-1 font-semibold">{children}</span>
      {right}
    </div>
  );
}

/** "3 of 4 passed" for a Playwright run. */
export function TestSummary({ run }: { run: RunResponse }) {
  const passed = run.results.filter((r) => r.status === 'passed').length;
  const ok = passed === run.results.length && !run.timedOut && run.results.length > 0;
  return (
    <Banner ok={ok} right={<span className="font-mono text-[11px]">{secs(run.durationMs)}</span>}>
      {passed} of {run.results.length} passed{run.timedOut ? ' · timed out' : ''}
    </Banner>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

/** One row per output. Passed rows start folded, failed rows open; Expand all / Collapse all on top. */
export function TestRows({ run }: { run: RunResponse }) {
  const initial = () => new Set(run.results.filter((r) => r.status === 'failed').map((r) => r.file));
  const [open, setOpen] = useState<Set<string>>(initial);
  // Re-open failed rows whenever a new run arrives.
  useEffect(() => setOpen(initial()), [run]);
  const toggle = (file: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(file)) next.delete(file);
      else next.add(file);
      return next;
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" onClick={() => setOpen(new Set(run.results.map((r) => r.file)))}>
          Expand all
        </Button>
        <Button size="sm" onClick={() => setOpen(new Set())}>
          Collapse all
        </Button>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Playwright results">
        {run.results.map((r) => {
          const b = BEAM[r.output];
          const isOpen = open.has(r.file);
          return (
            <li key={r.file} className="rounded-[10px] border border-line bg-card px-3 py-2.5">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`res-${r.file}`}
                onClick={() => toggle(r.file)}
                className="flex w-full cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={cn('shrink-0 text-muted transition-transform', isOpen && 'rotate-90')}>
                  <path d="M3 1.5L7 5L3 8.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                </svg>
                <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-[3px]', b.dot)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn('font-semibold', b.text)}>{b.name}</span>
                  <span className="truncate font-mono text-[11px] text-muted">{r.file}</span>
                </span>
                <span className="flex flex-col items-end gap-0.5">
                  <Badge tone={r.status === 'passed' ? 'pass' : r.status === 'skipped' ? 'neutral' : 'fail'}>
                    {r.status === 'passed' ? 'Pass' : r.status === 'skipped' ? 'Skipped' : 'Fail'}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted">{secs(r.durationMs)}</span>
                </span>
              </button>
              {isOpen && (
                <div id={`res-${r.file}`} className="mt-2 flex flex-col gap-2 border-t border-line pt-2">
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {r.tests.map((t, i) => (
                      <li key={i} className="text-[11px]">
                        <span className={t.status === 'passed' ? 'text-pass' : t.status === 'failed' ? 'text-fail' : 'text-muted'}>
                          {t.status === 'passed' ? '✓' : t.status === 'failed' ? '✗' : '–'}
                        </span>{' '}
                        {t.title} <span className="font-mono text-muted">{secs(t.durationMs)}</span>
                      </li>
                    ))}
                    {r.tests.length === 0 && <li className="text-[11px] text-muted">No tests reported.</li>}
                  </ul>
                  {r.error && (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-fail">Error</span>
                        <CopyButton text={r.error} label={`Copy the error of ${b.name}`} />
                      </div>
                      <pre className="m-0 max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-fail-tint p-2 font-mono text-[10.5px] text-fail">{r.error}</pre>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The agent run on its own: banner, each step, final state, time and cost. */
export function AgentResult({ agent }: { agent: AgentResponse }) {
  const ok = agent.steps.filter((s) => s.ok).length;
  return (
    <section aria-label="Agent run result" className="flex flex-col gap-2">
      <Banner ok={agent.status === 'pass'} right={<span className="font-mono text-[11px]">{secs(agent.durationMs)}</span>}>
        Agent run {agent.status === 'pass' ? 'passed' : 'failed'} · {ok} of {agent.steps.length} steps
        {agent.costUsd !== undefined ? ` · $${agent.costUsd.toFixed(4)}` : ''}
      </Banner>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Agent steps">
        {agent.steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2 rounded-[10px] border border-line bg-card px-2.5 py-2">
            <span className="w-5 shrink-0 font-mono text-[11px] text-muted">{s.order ?? i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="font-mono text-[11px] text-beam-agent">{s.tool}</span>
              {s.note && <span className="block text-[11px] text-muted">{s.note}</span>}
            </span>
            <Badge tone={s.ok ? 'pass' : 'fail'}>{s.ok ? 'OK' : 'Failed'}</Badge>
          </li>
        ))}
        {agent.steps.length === 0 && <li className="text-[11px] text-muted">The agent reported no steps.</li>}
      </ol>
      {agent.finalState !== undefined && (
        <details className="rounded-[10px] border border-line bg-card px-2.5 py-2">
          <summary className="cursor-pointer text-[12px] font-semibold">Final state</summary>
          <pre className="m-0 mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-surface p-2 font-mono text-[10.5px]">{JSON.stringify(agent.finalState, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
