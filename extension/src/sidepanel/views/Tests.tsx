import { useEffect, useState } from 'react';
import type { Settings } from '../../shared/schemas';
import { FileList, FILE_LABEL, Notes } from '../components/FileList';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { EmptyState } from '../components/EmptyState';
import { buildReport } from '../export/report';
import { downloadZip } from '../export/zip';
import { chromeVersion, downloadText } from '../lib/download';
import { runTests, specFiles } from '../lib/run';
import { useSession } from '../lib/session';
import { useExportBundle } from '../lib/useExport';
import { useInputChecks } from '../lib/validation';
import type { BackendState } from '../lib/useBackendStatus';
import { clock, TestRows, TestSummary } from './Results';

export const EXTENSION_VERSION = '0.1.0';

/** Playwright: choose which specs to run, run them, read the results, download the files or a report. */
export function TestsView({ settings, backend }: { settings: Settings | null; backend: BackendState }) {
  const { session, saveTestRun } = useSession();
  const checks = useInputChecks(session, settings);
  const { bundle, error } = useExportBundle(session);
  const specs = bundle ? specFiles(bundle) : [];
  const [selected, setSelected] = useState<Set<string>>(new Set(specs));
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<{ error: string; log?: string } | null>(null);
  const specKey = specs.join('|');
  // Select every spec again when the set of spec files changes.
  useEffect(() => setSelected(new Set(specs)), [specKey]);

  if (!session || session.steps.length === 0) {
    return (
      <EmptyState title="No tests yet">
        Record and map a journey first. You will get UI, WebMCP and parity specs and a WebMCP contract to run here.
      </EmptyState>
    );
  }
  if (session.status === 'recording') return <EmptyState title="Recording in progress">Stop the recording, map it, then run the tests.</EmptyState>;
  if (!bundle) return <p className="m-0 text-[12px] text-fail">{error ?? 'Export failed.'}</p>;

  const confirmedWithTool = session.mappings.filter((m) => m.confirmed && m.tool !== null);
  const invalid = confirmedWithTool.filter((m) => checks.get(m.stepId)?.state === 'invalid');
  const stepNo = (id: string) => session.steps.find((s) => s.id === id)?.seq;
  const blocked = invalid.length > 0;
  const canRun = !blocked && !busy && backend.kind === 'ok';
  const saved = session.lastTestRun;
  const testFiles = bundle.files.filter((f) => f.beam !== 'agent');
  const notes = bundle.notes.filter((n) => n.area !== 'agent').map((n) => n.text);
  const beamOf = (path: string) => bundle.files.find((f) => f.path === path)?.beam ?? 'config';

  const start = async (only: string[] | undefined) => {
    if (!settings) return;
    setBusy(true);
    setRunError(null);
    const r = await runTests(settings, bundle, only);
    setBusy(false);
    if (r.ok) await saveTestRun(only ?? specs, r.data);
    else setRunError(r);
  };

  const report = () =>
    downloadText(
      `${bundle.slug}-report.html`,
      buildReport({
        session,
        slug: bundle.slug,
        notes: bundle.notes.map((n) => n.text),
        ...(saved ? { tests: saved } : {}),
        ...(session.lastAgentRun ? { agent: session.lastAgentRun } : {}),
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
        <h2 className="m-0 text-[13px] font-semibold">Playwright tests</h2>
        <p className="m-0 text-[12px] text-muted">
          {specs.length} spec file(s) · {confirmedWithTool.length} confirmed tool call(s) · {session.parityPairs.length} parity check(s)
        </p>
        {blocked && (
          <p role="alert" className="m-0 text-[12px] text-fail">
            Fix the input of step {invalid.map((m) => stepNo(m.stepId)).join(', ')} in the Map tab: it does not match the tool's input schema.
          </p>
        )}

        <fieldset className="m-0 flex min-w-0 flex-col gap-1 rounded-lg border border-line p-2">
          <legend className="px-1 text-[11px] font-semibold">Choose what to run</legend>
          {specs.map((path) => (
            <label key={path} className="flex cursor-pointer items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={selected.has(path)}
                onChange={(e) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(path);
                    else next.delete(path);
                    return next;
                  })
                }
              />
              <span className="font-semibold">{FILE_LABEL[beamOf(path)]}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted">{path}</span>
            </label>
          ))}
        </fieldset>

        <div className="flex gap-2">
          <Button className="flex-1" variant="primary" disabled={!canRun || selected.size === 0} onClick={() => void start(specs.filter((s) => selected.has(s)))}>
            {busy ? 'Running…' : `Run selected (${selected.size})`}
          </Button>
          <Button className="flex-1" variant="primary" disabled={!canRun} onClick={() => void start(undefined)}>
            Run all tests
          </Button>
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={blocked} onClick={() => downloadZip(bundle)} aria-label={`Download ${bundle.slug}.zip`}>
            Download tests (.zip)
          </Button>
          <Button className="flex-1" disabled={!saved && !session.lastAgentRun} onClick={report}>
            Download report (.html)
          </Button>
        </div>
        {backend.kind !== 'ok' && <p className="m-0 text-[11px] text-muted">Running tests needs the local backend (Settings).</p>}
        {backend.kind === 'ok' && !backend.health.playwright && (
          <p className="m-0 text-[11px] text-warn">Playwright is not installed in the backend's WORKSPACE_DIR yet; a run will say how.</p>
        )}
        <p role="status" aria-live="polite" className="m-0 text-[12px] text-muted empty:hidden">
          {busy ? 'Running Playwright in the workspace… this can take a minute.' : ''}
        </p>
        {runError && (
          <div role="alert" className="flex flex-col gap-1">
            <p className="m-0 text-[12px] text-fail">{runError.error}</p>
            {runError.log && <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-fail-tint p-2 font-mono text-[10.5px] text-fail">{runError.log}</pre>}
          </div>
        )}
      </Card>

      {saved && (
        <section aria-label="Test results" className="flex flex-col gap-2">
          <p className="m-0 text-[11px] text-muted">
            Last run at {clock(saved.at)} · {saved.selected.length} of {specs.length} spec file(s)
          </p>
          <TestSummary run={saved.run} />
          <TestRows run={saved.run} />
          {saved.run.log && <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-surface p-2 font-mono text-[10.5px] text-muted">{saved.run.log}</pre>}
          <p className="m-0 text-[11px] text-muted">
            Files written to <span className="font-mono">{saved.run.folder}</span>
          </p>
        </section>
      )}

      <Notes notes={notes} />
      <FileList files={testFiles} label="Test files" />
    </div>
  );
}
