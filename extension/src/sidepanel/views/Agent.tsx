import { useState } from 'react';
import type { Settings } from '../../shared/schemas';
import { FileList, Notes } from '../components/FileList';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { EmptyState } from '../components/EmptyState';
import { confirmedCalls } from '../export/common';
import { buildReport } from '../export/report';
import { downloadZip } from '../export/zip';
import { chromeVersion, downloadText } from '../lib/download';
import { agentRun } from '../lib/run';
import { useSession } from '../lib/session';
import { useExportBundle } from '../lib/useExport';
import type { BackendState } from '../lib/useBackendStatus';
import { AgentResult, clock } from './Results';
import { EXTENSION_VERSION } from './Tests';

/** Chrome DevTools MCP: the plan the agent follows, the MCP kit, the agent run and its result. */
export function AgentView({ settings, backend }: { settings: Settings | null; backend: BackendState }) {
  const { session, saveAgentRun } = useSession();
  const { bundle, error } = useExportBundle(session);
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<{ error: string; log?: string } | null>(null);

  if (!session || session.steps.length === 0) {
    return (
      <EmptyState title="No agent plan yet">
        Record and map a journey first. Claude Code then replays its confirmed tool calls through Chrome DevTools MCP.
      </EmptyState>
    );
  }
  if (session.status === 'recording') return <EmptyState title="Recording in progress">Stop the recording, map it, then start an agent run.</EmptyState>;
  if (!bundle) return <p className="m-0 text-[12px] text-fail">{error ?? 'Export failed.'}</p>;

  const plan = confirmedCalls(session).filter((c) => c.step.frameId === 0);
  const kitFiles = bundle.files.filter((f) => f.beam === 'agent');
  const notes = bundle.notes.filter((n) => n.area !== 'tests').map((n) => n.text);
  const saved = session.lastAgentRun;
  const cliMissing = backend.kind === 'ok' && !backend.health.claudeCli;
  const canRun = !busy && backend.kind === 'ok' && plan.length > 0;

  const start = async () => {
    if (!settings) return;
    setBusy(true);
    setRunError(null);
    const r = await agentRun(settings, bundle);
    setBusy(false);
    if (r.ok) await saveAgentRun(r.data);
    else setRunError(r);
  };

  const report = () =>
    downloadText(
      `${bundle.slug}-report.html`,
      buildReport({
        session,
        slug: bundle.slug,
        notes: bundle.notes.map((n) => n.text),
        ...(session.lastTestRun ? { tests: session.lastTestRun } : {}),
        ...(saved ? { agent: saved } : {}),
        generatedAt: new Date(),
        versions: {
          chrome: chromeVersion(),
          playwright: backend.kind === 'ok' ? backend.health.playwright : null,
          claudeCli: backend.kind === 'ok' ? backend.health.claudeCli : null,
          extension: EXTENSION_VERSION,
        },
      }),
      'text/html',
    );

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-2">
        <h2 className="m-0 text-[13px] font-semibold">Agent run · Chrome DevTools MCP</h2>
        <p className="m-0 text-[12px] text-muted">
          Claude Code opens the page in Chrome through DevTools MCP and calls the page's WebMCP tools in this order. It does not click or type.
        </p>
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Agent plan">
          {plan.map(({ step, mapping }, i) => (
            <li key={step.id} className="flex items-start gap-2 rounded-[10px] border border-line bg-card px-2.5 py-2">
              <span className="w-5 shrink-0 font-mono text-[11px] text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="font-mono text-[11px] text-beam-agent">{mapping.tool}</span>
                <span className="block truncate font-mono text-[10.5px] text-muted" title={JSON.stringify(mapping.input ?? {})}>
                  {JSON.stringify(mapping.input ?? {})} · from step {step.seq}
                </span>
              </span>
            </li>
          ))}
          {plan.length === 0 && (
            <li className="text-[12px] text-muted">No confirmed main-page tool calls yet. Confirm tool rows in the Map tab; calls inside iframes stay in the Playwright specs.</li>
          )}
        </ol>
        <div className="flex gap-2">
          <Button className="flex-1" variant="agent" disabled={!canRun || cliMissing} onClick={() => void start()}>
            {busy ? 'Agent running…' : 'Start agent run'}
          </Button>
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => downloadZip({ slug: `${bundle.slug}-mcp-kit`, files: kitFiles, warnings: [], notes: [] })}>
            Download MCP kit (.zip)
          </Button>
          <Button className="flex-1" disabled={!saved && !session.lastTestRun} onClick={report}>
            Download report (.html)
          </Button>
        </div>
        {backend.kind !== 'ok' && <p className="m-0 text-[11px] text-muted">An agent run needs the local backend (Settings).</p>}
        {cliMissing && <p className="m-0 text-[11px] text-warn">Claude Code CLI not found: install it (INSTALLATION step 9) to start an agent run.</p>}
        <p role="status" aria-live="polite" className="m-0 text-[12px] text-muted empty:hidden">
          {busy ? 'Claude Code is replaying the journey through DevTools MCP…' : ''}
        </p>
        {runError && (
          <div role="alert" className="flex flex-col gap-1">
            <p className="m-0 text-[12px] text-fail">{runError.error}</p>
            {runError.log && <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-fail-tint p-2 font-mono text-[10.5px] text-fail">{runError.log}</pre>}
          </div>
        )}
      </Card>

      {saved && (
        <section aria-label="Agent results" className="flex flex-col gap-2">
          <p className="m-0 text-[11px] text-muted">Last agent run at {clock(saved.at)}</p>
          <AgentResult agent={saved.agent} />
          <p className="m-0 text-[11px] text-muted">
            Files in <span className="font-mono">{saved.agent.folder}</span>
          </p>
        </section>
      )}

      <Notes notes={notes} />
      <FileList files={kitFiles} label="MCP kit files" />
    </div>
  );
}
