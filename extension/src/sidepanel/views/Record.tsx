import { useEffect, useState } from 'react';
import type { Step, ToolCall, ToolDef, ToolSample } from '../../shared/types';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Chip } from '../components/ui/chip';
import { EmptyState } from '../components/EmptyState';
import { useSession } from '../lib/session';

const ACTION_LABEL: Record<Step['action'], string> = {
  click: 'click',
  fill: 'fill',
  selectOption: 'select',
  check: 'check',
  uncheck: 'uncheck',
  press: 'press',
  submit: 'submit',
  navigate: 'navigate',
  assert: 'assert',
};

function elapsed(from: number, to: number): string {
  const s = Math.max(0, Math.round((to - from) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="m-0 mt-1 text-[12px] font-semibold uppercase tracking-[0.6px] text-muted">
        {title} ({count})
      </h2>
      {children}
    </section>
  );
}

function StepRow({ step }: { step: Step }) {
  const detail = step.action === 'navigate' ? step.url : step.locator?.value ?? '';
  const value = step.action === 'navigate' ? null : step.value;
  return (
    <li className="flex flex-col gap-1 rounded-[10px] border border-line bg-card px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="w-5 shrink-0 font-mono text-[11px] text-muted">{step.seq}</span>
        <Chip tone={step.action === 'assert' ? 'parity' : 'ui'} className="font-body font-semibold">
          {ACTION_LABEL[step.action]}
        </Chip>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={detail}>
          {detail}
        </span>
        {step.frameId !== 0 && (
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted" title={`Inside an iframe: ${step.url}`}>
            iframe
          </span>
        )}
      </div>
      {value !== null && value !== undefined && value !== '' && (
        <div className="truncate pl-7 font-mono text-[11px] text-muted" title={value}>
          → {value}
        </div>
      )}
    </li>
  );
}

function ToolChip({ tool }: { tool: ToolDef }) {
  const label = [tool.name, tool.annotations?.readOnly ? 'read' : null, tool.frameId !== 0 ? 'iframe' : null].filter(Boolean).join(' · ');
  return (
    <li>
      <Chip tone={tool.annotations?.readOnly ? 'contract' : 'webmcp'} className="py-1" title={tool.frameId !== 0 ? `Registered inside an iframe: ${tool.url}` : undefined}>
        {label}
        {tool.source === 'listed' && (
          <span className="ml-1 text-warn" title="Registered before ParityWright loaded, or a declarative form tool: its calls are not captured.">
            *
          </span>
        )}
      </Chip>
    </li>
  );
}

function CallRow({ call, steps }: { call: ToolCall; steps: Step[] }) {
  const after = steps.find((s) => s.id === call.afterStepId);
  return (
    <li className="flex items-center gap-2 rounded-[10px] border border-line bg-card px-2.5 py-2">
      <span aria-hidden="true" className={`h-[7px] w-[7px] shrink-0 rounded-full ${call.isError ? 'bg-fail' : 'bg-pass'}`} />
      <span className="sr-only">{call.isError ? 'Error' : 'OK'}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={JSON.stringify(call.input)}>
        {call.tool} {JSON.stringify(call.input)}
      </span>
      <span className="shrink-0 text-[11px] text-muted">{after ? `after step ${after.seq}` : 'before steps'}</span>
    </li>
  );
}

function SampleRow({ sample }: { sample: ToolSample }) {
  const out = sample.output as { structuredContent?: unknown } | null;
  const text = JSON.stringify(out && typeof out === 'object' && 'structuredContent' in out ? out.structuredContent : sample.output);
  return (
    <li className="flex items-center gap-2 rounded-[10px] border border-line bg-card px-2.5 py-2">
      <span aria-hidden="true" className={`h-[7px] w-[7px] shrink-0 rounded-full ${sample.isError ? 'bg-fail' : 'bg-pass'}`} />
      <span className="sr-only">{sample.isError ? 'Error' : 'OK'}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={text}>
        {sample.tool} → {text}
      </span>
      <span className="shrink-0 text-[11px] text-muted">sample at stop</span>
    </li>
  );
}

export function RecordView() {
  const { session, assertMode, error, busy, start, stop, setAssert, rename } = useSession();
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState('');
  const recording = session?.status === 'recording';

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => setName(session?.name ?? ''), [session?.id, session?.name]);

  const listed = session?.tools.some((t) => t.source === 'listed') ?? false;

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-2.5">
        {session ? (
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`h-[9px] w-[9px] shrink-0 rounded-full ${recording ? 'bg-fail' : 'bg-muted'}`}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <label htmlFor="journey-name" className="sr-only">
                Journey name
              </label>
              <input
                id="journey-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => name.trim() && name !== session.name && void rename(name.trim())}
                className="min-w-0 border-0 bg-transparent p-0 text-[13px] font-semibold text-ink"
              />
              <span className="truncate font-mono text-[11px] text-muted" title={session.startUrl}>
                {new URL(session.startUrl).host} · {recording ? `recording ${elapsed(session.startedAt, now)}` : `stopped · ${session.steps.length} steps`}
              </span>
            </div>
          </div>
        ) : (
          <p className="m-0 text-[12px] leading-[1.5] text-muted">
            Open the page you want to test in this tab, then start. ParityWright reloads the page once so it can capture every WebMCP tool from the first script.
          </p>
        )}
        <div className="flex gap-2">
          {recording ? (
            <>
              <Button variant="danger" className="flex-1" onClick={() => void stop()} disabled={busy}>
                Stop
              </Button>
              <Button
                className={`flex-1 ${assertMode ? 'border-beam-parity bg-beam-parity-tint text-beam-parity' : ''}`}
                aria-pressed={assertMode}
                onClick={() => void setAssert(!assertMode)}
                disabled={busy}
                title="Next click on the page becomes an assertion instead of an action"
              >
                {assertMode ? 'Click an element…' : 'Assert mode'}
              </Button>
            </>
          ) : (
            <Button variant="primary" className="flex-1" onClick={() => void start()} disabled={busy}>
              {session ? 'New recording' : 'Start recording'}
            </Button>
          )}
        </div>
        <p role="alert" className="m-0 text-[12px] text-fail empty:hidden">
          {error ?? ''}
        </p>
      </Card>

      {!session && (
        <EmptyState title="No recording yet">
          Each click, fill, selection and key press becomes a step with a Playwright locator, and every WebMCP tool the page registers is listed below.
        </EmptyState>
      )}

      {session && (
        <>
          <Section title="Steps" count={session.steps.length}>
            {session.steps.length === 0 ? (
              <p className="m-0 text-[12px] text-muted">Waiting for the first action…</p>
            ) : (
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {session.steps.map((s) => (
                  <StepRow key={s.id} step={s} />
                ))}
              </ol>
            )}
          </Section>

          <Section title="WebMCP tools" count={session.tools.length}>
            {session.tools.length === 0 ? (
              <p className="m-0 text-[12px] text-muted">No WebMCP tools found on this page yet.</p>
            ) : (
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {session.tools.map((t) => (
                  <ToolChip key={`${t.frameId}:${t.name}`} tool={t} />
                ))}
              </ul>
            )}
            {listed && <p className="m-0 text-[11px] text-warn">* Found by listing only: calls to this tool are not captured.</p>}
          </Section>

          <Section title="Tool calls" count={session.toolCalls.length}>
            {session.toolCalls.length === 0 ? (
              <p className="m-0 text-[12px] text-muted">Run a tool from the DevTools WebMCP panel, or let the page call one.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {session.toolCalls.map((c) => (
                  <CallRow key={c.id} call={c} steps={session.steps} />
                ))}
              </ul>
            )}
          </Section>

          {session.status === 'stopped' && (session.samples?.length ?? 0) > 0 && (
            <Section title="Samples at stop" count={session.samples!.length}>
              <p className="m-0 text-[11px] text-muted">Read-only tools run once with {'{}'} after Stop. Used to suggest parity fields; not part of the journey.</p>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {session.samples!.map((s) => (
                  <SampleRow key={`${s.frameId}:${s.tool}`} sample={s} />
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

