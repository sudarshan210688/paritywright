import { useEffect, useId, useState } from 'react';
import type { Settings } from '../../shared/schemas';
import type { Mapping, ParityPair, Session, Step, ToolDef } from '../../shared/types';
import { Badge, type BadgeTone } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Chip } from '../components/ui/chip';
import { EmptyState } from '../components/EmptyState';
import { gemma, type GemmaState } from '../llm/engine';
import { mapSession, type MapTimings } from '../llm/mapper';
import { isCached } from '../llm/modelCache';
import { formatBytes, getModel, MODELS, modelUrl } from '../llm/registry';
import { useSession } from '../lib/session';
import { bestField, checkField, resultFields, sampleOutput, type FieldCheck } from '../lib/parityMatch';
import { useInputChecks, type InputCheck } from '../lib/validation';

const providerName = (p: Settings['fallbackProvider']) => (p === 'openai' ? 'OpenAI' : 'Anthropic');

function useGemmaState(): GemmaState {
  const [s, setS] = useState<GemmaState>(gemma.state);
  useEffect(() => gemma.subscribe(setS), []);
  return s;
}

function GemmaStatus({ state, cached }: { state: GemmaState; cached: boolean | null }) {
  if (state.kind === 'ready') {
    const m = getModel(state.model);
    return (
      <p className="m-0 text-[12px]">
        <Badge tone="pass">Ready</Badge> <span className="ml-1">{m.label} · {state.backend === 'gpu' ? 'WebGPU' : 'CPU (slow)'}</span>
      </p>
    );
  }
  if (state.kind === 'loading') {
    const m = state.model ? getModel(state.model) : null;
    const pct = state.total && state.loaded !== undefined ? Math.min(100, Math.round((state.loaded / state.total) * 100)) : null;
    const what = state.phase === 'download' ? 'Downloading' : state.phase === 'cache' ? 'Reading from cache' : state.phase === 'init' ? 'Starting' : 'Loading';
    return (
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-[12px]">
          {what} {m?.label ?? 'Gemma'}
          {pct !== null && state.phase === 'download' ? ` · ${pct}% (${formatBytes(state.loaded ?? 0)} of ${formatBytes(state.total ?? 0)})` : ''}
        </p>
        <div
          role="progressbar"
          aria-label={`${what} ${m?.label ?? 'Gemma'}`}
          aria-valuemin={0}
          aria-valuemax={100}
          {...(pct !== null ? { 'aria-valuenow': pct } : {})}
          className="h-1.5 overflow-hidden rounded-full bg-line"
        >
          <div className="h-full bg-primary transition-[width]" style={{ width: `${pct ?? 15}%` }} />
        </div>
      </div>
    );
  }
  if (state.kind === 'failed') {
    return (
      <p className="m-0 text-[12px] text-warn">
        Gemma unavailable — mapping uses the fallback model.
        <span className="block text-[11px] text-muted">{[state.error, ...state.tried].join(' · ')}</span>
      </p>
    );
  }
  const first = MODELS[0]!;
  return (
    <p className="m-0 text-[12px] leading-[1.5] text-muted">
      Runs in your browser with WebGPU; no API key.{' '}
      {cached === false ? `First use downloads ${first.label} (${formatBytes(first.sizeBytes)}) once and keeps it cached.` : 'Model cached.'}
    </p>
  );
}

function confidenceTone(m: Mapping): BadgeTone {
  if (m.tool === null) return 'neutral';
  return m.confidence >= 0.9 ? 'pass' : m.confidence >= 0.6 ? 'warn' : 'fail';
}

const OTHER = '__other__';

function ParityPicker({
  step,
  tools,
  session,
  pair,
  onSet,
  onRemove,
}: {
  step: Step;
  tools: ToolDef[];
  session: Pick<Session, 'toolCalls' | 'samples'>;
  pair: ParityPair | undefined;
  onSet: (p: ParityPair) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const readTools = tools.filter((t) => t.frameId === step.frameId && t.annotations?.readOnly);
  const [tool, setTool] = useState(pair?.readTool ?? '');
  const [path, setPath] = useState(pair?.resultPath ?? '');
  const [typing, setTyping] = useState(false);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    setTool(pair?.readTool ?? '');
    setPath(pair?.resultPath ?? '');
  }, [pair?.readTool, pair?.resultPath]);

  const output = tool ? sampleOutput(session, tool, step.frameId) : undefined;
  const fields = output !== undefined ? resultFields(output) : [];
  const text = step.value;
  const check = tool && path.trim() ? checkField(output, path, text) : null;
  const listed = fields.some((f) => f.path === path);
  const showInput = typing || output === undefined || (!!path && !listed);

  const save = (t: string, p: string) => {
    if (!t) onRemove();
    else if (p.trim()) onSet({ assertStepId: step.id, readTool: t, resultPath: p.trim() });
  };

  const chooseTool = (t: string) => {
    setTool(t);
    setTyping(false);
    setAuto(false);
    if (!t) {
      setPath('');
      onRemove();
      return;
    }
    const out = sampleOutput(session, t, step.frameId);
    const best = out !== undefined ? bestField(resultFields(out), text) : null;
    if (best) {
      setPath(best.path);
      setAuto(true);
      save(t, best.path);
    } else setPath('');
  };

  if (readTools.length === 0) return null;
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 rounded-lg border border-beam-parity-tint bg-beam-parity-tint/40 p-2">
      <legend className="px-1 text-[11px] font-semibold text-beam-parity">Parity check (optional)</legend>
      <p className="m-0 text-[11px] text-muted">After this step, the UI text must contain the value this read-only tool reports.</p>
      <label htmlFor={`${id}-t`} className="sr-only">
        Read-only tool for step {step.seq}
      </label>
      <select
        id={`${id}-t`}
        value={tool}
        onChange={(e) => chooseTool(e.target.value)}
        className="h-8 w-full min-w-0 rounded-lg border border-line bg-card px-2 font-mono text-[11px] text-ink"
      >
        <option value="">No parity check</option>
        {readTools.map((t) => (
          <option key={t.name} value={t.name}>
            {t.name}
          </option>
        ))}
      </select>
      {tool && (
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-f`} className="text-[11px] font-semibold">
            Result field
          </label>
          {fields.length > 0 && (
            <select
              id={`${id}-f`}
              value={showInput ? OTHER : path}
              onChange={(e) => {
                setAuto(false);
                if (e.target.value === OTHER) {
                  setTyping(true);
                  return;
                }
                setTyping(false);
                setPath(e.target.value);
                save(tool, e.target.value);
              }}
              className="h-8 w-full min-w-0 rounded-lg border border-line bg-card px-2 font-mono text-[11px] text-ink"
            >
              {!path && !showInput && <option value="">Pick a field…</option>}
              {fields.map((f) => (
                <option key={f.path} value={f.path}>
                  {checkField(output, f.path, text).state === 'match' ? '✓ ' : ''}
                  {f.path} = {f.value.length > 40 ? `${f.value.slice(0, 40)}…` : f.value}
                </option>
              ))}
              <option value={OTHER}>Other… (type a path)</option>
            </select>
          )}
          {showInput && (
            <>
              <label htmlFor={`${id}-p`} className="sr-only">
                Result field path for step {step.seq}
              </label>
              <input
                id={fields.length > 0 ? `${id}-p` : `${id}-f`}
                value={path}
                placeholder="structuredContent.item_count"
                onChange={(e) => {
                  setAuto(false);
                  setPath(e.target.value);
                }}
                onBlur={() => save(tool, path)}
                spellCheck={false}
                className="h-8 w-full min-w-0 rounded-lg border border-line bg-card px-2 font-mono text-[11px] text-ink"
              />
            </>
          )}
          <ParityStatus check={check} auto={auto} tool={tool} hasSample={output !== undefined} text={text} />
        </div>
      )}
    </fieldset>
  );
}

function ParityStatus({ check, auto, tool, hasSample, text }: { check: FieldCheck | null; auto: boolean; tool: string; hasSample: boolean; text: string | undefined }) {
  const quote = text && text.length > 60 ? `${text.slice(0, 60)}…` : text;
  if (!check) {
    return (
      <span className="text-[11px] text-muted">
        {hasSample ? `No field of ${tool} appears in the asserted text: pick one, or check the assert step.` : `No result of ${tool} yet: type a path such as structuredContent.item_count.`}
      </span>
    );
  }
  if (check.state === 'match')
    return (
      <span role="status" className="break-words text-[11px] text-pass">
        ✓ {auto ? 'Picked automatically: ' : ''}"{check.value}" is in the UI text "{quote}".
      </span>
    );
  if (check.state === 'notInText')
    return (
      <span role="status" className="break-words text-[11px] text-warn">
        "{check.value}" is not in the asserted text "{quote}": the parity test will fail.
      </span>
    );
  if (check.state === 'missing')
    return (
      <span role="status" className="text-[11px] text-fail">
        {tool} has no field at this path. Use a path from its result, for example structuredContent.item_count.
      </span>
    );
  return <span className="text-[11px] text-muted">No result of {tool} to check this path against.</span>;
}

function MappingRow({
  step,
  mapping,
  tools,
  steps,
  check,
  parity,
  onUpdate,
}: {
  step: Step;
  mapping: Mapping | undefined;
  tools: ToolDef[];
  steps: Step[];
  check: InputCheck | undefined;
  parity: React.ReactNode;
  onUpdate: (patch: Partial<Omit<Mapping, 'stepId'>>) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  useEffect(() => {
    setText(mapping?.input === null || mapping?.input === undefined ? '' : JSON.stringify(mapping.input, null, 2));
    setJsonError(null);
  }, [mapping?.input]);

  const frameTools = tools.filter((t) => t.frameId === step.frameId);
  const isAssert = step.action === 'assert';
  const folded = mapping?.foldedInto ? steps.find((s) => s.id === mapping.foldedInto) : undefined;
  const detail = step.action === 'navigate' ? step.url : step.locator?.value ?? '';

  const commitInput = () => {
    if (!mapping || mapping.tool === null) return;
    try {
      const parsed = text.trim() ? (JSON.parse(text) as unknown) : {};
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Input must be a JSON object.');
      setJsonError(null);
      if (JSON.stringify(parsed) !== JSON.stringify(mapping.input)) onUpdate({ input: parsed, model: 'edited', confirmed: false });
    } catch (e) {
      setJsonError((e as Error).message);
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-[10px] border border-line bg-card px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="w-5 shrink-0 font-mono text-[11px] text-muted">{step.seq}</span>
        <Chip tone={step.action === 'assert' ? 'parity' : 'ui'} className="font-body font-semibold">
          {step.action}
        </Chip>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={detail}>
          {detail}
        </span>
      </div>
      {!mapping ? (
        <p className="m-0 pl-7 text-[11px] text-muted">Not mapped yet.</p>
      ) : (
        <div className="flex min-w-0 flex-col gap-1.5 pl-7">
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-tool`} className="sr-only">
              Tool for step {step.seq}
            </label>
            <select
              id={`${id}-tool`}
              value={isAssert ? '' : (mapping.tool ?? '')}
              disabled={isAssert}
              title={isAssert ? 'An assert checks the page and never calls a tool. Pick the read-only tool under Parity check.' : undefined}
              onChange={(e) => {
                const tool = e.target.value || null;
                if (!tool) setJsonError(null);
                onUpdate({ tool, input: tool ? (mapping.input ?? {}) : null, model: 'edited', confirmed: false });
              }}
              className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-card px-2 font-mono text-[11px] text-ink"
            >
              <option value="">No tool</option>
              {!isAssert && frameTools.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                  {t.annotations?.readOnly ? ' · read' : ''}
                </option>
              ))}
            </select>
            <Badge tone={confidenceTone(mapping)}>{mapping.confidence.toFixed(2)}</Badge>
          </div>
          {isAssert && <p className="m-0 text-[11px] text-muted">Asserts always use No tool. Choose the read-only tool under Parity check.</p>}
          <p className="m-0 text-[11px] leading-[1.45] text-muted">
            {mapping.reason}
            <span className="ml-1 font-mono">· {mapping.model}</span>
          </p>
          {folded && <p className="m-0 text-[11px] text-beam-ui">↳ folded into step {folded.seq}</p>}
          {!isAssert && mapping.tool !== null && (
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-input`} className="text-[11px] font-semibold">
                Input
              </label>
              <textarea
                id={`${id}-input`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={commitInput}
                rows={Math.min(8, Math.max(2, text.split('\n').length))}
                spellCheck={false}
                aria-invalid={!!jsonError}
                aria-describedby={jsonError ? `${id}-err` : undefined}
                className="w-full resize-y rounded-lg border border-line bg-surface p-2 font-mono text-[11px] text-ink"
              />
              {jsonError && (
                <span id={`${id}-err`} className="text-[11px] text-fail">
                  {jsonError}
                </span>
              )}
            </div>
          )}
          {!isAssert && mapping.tool !== null && check?.state === 'invalid' && (
            <ul className="m-0 list-none p-0 text-[11px] text-fail" aria-label={`Input errors for step ${step.seq}`}>
              {check.errors.slice(0, 4).map((e, i) => (
                <li key={i}>
                  <span className="font-mono">{e.path}</span> {e.message}
                </li>
              ))}
            </ul>
          )}
          {mapping.missing && mapping.missing.length > 0 && (
            <p className="m-0 text-[11px] text-fail">Missing: {mapping.missing.join(', ')}</p>
          )}
          {parity}
          <div>
            <Button
              size="sm"
              variant={mapping.confirmed ? 'primary' : 'secondary'}
              aria-pressed={mapping.confirmed}
              onClick={() => onUpdate({ confirmed: !mapping.confirmed })}
              disabled={!!jsonError || (!isAssert && mapping.tool !== null && check?.state === 'invalid' && !mapping.confirmed)}
              title={!isAssert && mapping.tool !== null && check?.state === 'invalid' ? 'Fix the input first: it does not match the tool\'s input schema.' : undefined}
            >
              {mapping.confirmed ? 'Confirmed' : 'Confirm'}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function readyToConfirm(m: Mapping, check: InputCheck | undefined, step?: Step): boolean {
  return step?.action !== 'assert' && m.tool !== null && !(m.missing && m.missing.length) && check?.state !== 'invalid';
}

export function MapView({ settings }: { settings: Settings | null }) {
  const { session, setMappings, updateMapping, setParity, removeParity, error: sessionError } = useSession();
  const checks = useInputChecks(session, settings);
  const gemmaState = useGemmaState();
  const [cached, setCached] = useState<boolean | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [timings, setTimings] = useState<MapTimings[]>([]);

  useEffect(() => {
    void Promise.all(MODELS.map((m) => isCached(modelUrl(m)))).then((r) => setCached(r.some(Boolean)));
  }, [gemmaState.kind]);

  if (!session || session.steps.length === 0) {
    return (
      <EmptyState title="Nothing to map yet">
        Record a journey first. Each step will get a suggested WebMCP tool and input that you can edit and confirm.
      </EmptyState>
    );
  }

  const recording = session.status === 'recording';
  const canFallback = !!settings?.token;
  const run = async (fallbackOnly: boolean) => {
    if (!settings) return;
    setRunning(true);
    setError(null);
    setNotes([]);
    try {
      const r = await mapSession(session as Session, { settings, gemma, fallbackOnly, onStatus: setStatus });
      await setMappings(r.mappings);
      setNotes(r.notes);
      setTimings(r.timings);
      setStatus(`Mapped ${r.mappings.length} steps.`);
    } catch (e) {
      setError((e as Error).message);
      setStatus('');
    } finally {
      setRunning(false);
    }
  };

  // The model card already explains why Gemma is unavailable.
  const shownNotes = gemmaState.kind === 'failed' ? notes.filter((n) => !n.startsWith('Gemma unavailable')) : notes;
  const byStep = new Map(session.mappings.map((m) => [m.stepId, m]));
  const confirmable = session.mappings.filter((m) => readyToConfirm(m, checks.get(m.stepId), session.steps.find((s) => s.id === m.stepId)) && !m.confirmed);
  const confirmed = session.mappings.filter((m) => m.confirmed).length;

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-2.5">
        <h2 className="m-0 text-[13px] font-semibold">Gemma (in browser)</h2>
        <GemmaStatus state={gemmaState} cached={cached} />
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" disabled={running || recording} onClick={() => void run(false)}>
            {session.mappings.length ? 'Map again' : cached === false && gemmaState.kind === 'idle' ? 'Download and map' : 'Map steps'}
          </Button>
          <Button
            className="flex-1"
            disabled={running || recording || !canFallback}
            onClick={() => void run(true)}
            title={canFallback ? `Skip Gemma and use ${providerName(settings!.fallbackProvider)} through the local backend` : 'Set the backend token in Settings first'}
          >
            Use {providerName(settings?.fallbackProvider ?? 'openai')}
          </Button>
          {running && (
            <Button variant="ghost" className="text-muted" onClick={() => gemma.cancel()}>
              Cancel
            </Button>
          )}
        </div>
        {recording && <p className="m-0 text-[12px] text-warn">Stop the recording first.</p>}
        <p role="status" aria-live="polite" className="m-0 text-[12px] text-muted empty:hidden">
          {status}
        </p>
        <p role="alert" className="m-0 text-[12px] text-fail empty:hidden">
          {error ?? sessionError ?? ''}
        </p>
        {shownNotes.length > 0 && (
          <ul className="m-0 list-disc pl-4 text-[11px] text-warn">
            {shownNotes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
        {timings.length > 0 && (
          <details className="text-[11px] text-muted">
            <summary className="cursor-pointer">Timing</summary>
            <ul className="m-0 list-none p-0 font-mono">
              {timings.map((t, i) => (
                <li key={i}>
                  {t.model}: {t.ttftMs !== null ? `first token ${t.ttftMs} ms · ` : ''}total {t.totalMs} ms
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      {session.mappings.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="flex-1 text-[12px] text-muted">
            {confirmed} of {session.steps.length} confirmed
          </span>
          <Button
            size="sm"
            disabled={confirmable.length === 0}
            onClick={() => void Promise.all(confirmable.map((m) => updateMapping(m.stepId, { confirmed: true })))}
          >
            Confirm all with a tool
          </Button>
        </div>
      )}

      <section aria-label="Step mappings">
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {session.steps.map((s) => (
            <MappingRow
              key={s.id}
              step={s}
              mapping={byStep.get(s.id)}
              tools={session.tools}
              steps={session.steps}
              check={checks.get(s.id)}
              parity={
                s.action === 'assert' ? (
                  <ParityPicker
                    step={s}
                    tools={session.tools}
                    session={session}
                    pair={session.parityPairs.find((p) => p.assertStepId === s.id)}
                    onSet={(p) => void setParity(p)}
                    onRemove={() => void removeParity(s.id)}
                  />
                ) : null
              }
              onUpdate={(patch) => void updateMapping(s.id, patch)}
            />
          ))}
        </ol>
      </section>
    </div>
  );
}
