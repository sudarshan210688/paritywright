import { useEffect, useId, useState, type FormEvent } from 'react';
import { GEMMA_LIMITS, Settings as SettingsSchema, type Settings } from '../../shared/schemas';
import type { BackendState } from '../lib/useBackendStatus';
import { saveSettings } from '../lib/settings';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Badge } from './ui/badge';

type Errors = Partial<Record<keyof Settings, string>>;

const inputCls = 'h-9 w-full rounded-lg border border-line bg-card px-3 text-[13px] text-ink';

export function SettingsView({
  settings,
  backend,
  onSaved,
  onTest,
}: {
  settings: Settings;
  backend: BackendState;
  onSaved: (s: Settings) => void;
  onTest: () => void;
}) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [errors, setErrors] = useState<Errors>({});
  const [showToken, setShowToken] = useState(false);
  const [saved, setSaved] = useState(false);
  const ids = { url: useId(), token: useId(), provider: useId(), ctx: useId(), out: useId(), temp: useId() };

  useEffect(() => setDraft(settings), [settings]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = SettingsSchema.safeParse(draft);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Settings | undefined;
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      setSaved(false);
      return;
    }
    setErrors({});
    await saveSettings(parsed.data);
    onSaved(parsed.data);
    setSaved(true);
  };

  const health = backend.kind === 'ok' ? backend.health : null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 p-3.5" aria-labelledby="settings-title" noValidate>
      <h2 id="settings-title" className="m-0 text-[12px] font-semibold uppercase tracking-[0.6px] text-muted">
        Settings
      </h2>

      <Card className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.url} className="text-[12px] font-semibold">Backend URL</label>
          <input
            id={ids.url}
            className={inputCls + ' font-mono'}
            value={draft.backendUrl}
            onChange={(e) => setDraft({ ...draft, backendUrl: e.target.value })}
            aria-invalid={!!errors.backendUrl}
            aria-describedby={errors.backendUrl ? `${ids.url}-err` : undefined}
            spellCheck={false}
          />
          {errors.backendUrl && <span id={`${ids.url}-err`} className="text-[11px] text-fail">{errors.backendUrl}</span>}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.token} className="text-[12px] font-semibold">Token</label>
          <div className="flex gap-2">
            <input
              id={ids.token}
              type={showToken ? 'text' : 'password'}
              className={inputCls + ' font-mono'}
              value={draft.token}
              onChange={(e) => setDraft({ ...draft, token: e.target.value })}
              aria-invalid={!!errors.token}
              aria-describedby={`${ids.token}-help${errors.token ? ` ${ids.token}-err` : ''}`}
              autoComplete="off"
              spellCheck={false}
            />
            <Button size="md" onClick={() => setShowToken((v) => !v)} aria-pressed={showToken}>
              {showToken ? 'Hide' : 'Show'}
            </Button>
          </div>
          <span id={`${ids.token}-help`} className="text-[11px] text-muted">The TOKEN value from backend/.env.</span>
          {errors.token && <span id={`${ids.token}-err`} className="text-[11px] text-fail">{errors.token}</span>}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.provider} className="text-[12px] font-semibold">Fallback model provider</label>
          <select
            id={ids.provider}
            className={inputCls}
            value={draft.fallbackProvider}
            onChange={(e) => setDraft({ ...draft, fallbackProvider: e.target.value as Settings['fallbackProvider'] })}
          >
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
          <span className="text-[11px] text-muted">Used only when Gemma cannot run. API keys stay in backend/.env.</span>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h3 className="m-0 text-[12px] font-semibold">Gemma (in browser)</h3>
        <NumberField
          id={ids.ctx}
          label="Context window (tokens)"
          help={`Prompt + answer. ${GEMMA_LIMITS.context.min}–${GEMMA_LIMITS.context.max}, default ${GEMMA_LIMITS.context.default}. Larger needs more GPU memory; a change reloads the model.`}
          value={draft.gemmaContextTokens}
          step={1024}
          error={errors.gemmaContextTokens}
          onChange={(v) => setDraft({ ...draft, gemmaContextTokens: v ?? Number.NaN })}
        />
        <NumberField
          id={ids.out}
          label="Max output tokens"
          help={`Longest answer per call. ${GEMMA_LIMITS.output.min}–${GEMMA_LIMITS.output.max}, default ${GEMMA_LIMITS.output.default}; must be smaller than the context window.`}
          value={draft.gemmaMaxOutputTokens}
          step={256}
          error={errors.gemmaMaxOutputTokens}
          onChange={(v) => setDraft({ ...draft, gemmaMaxOutputTokens: v ?? Number.NaN })}
        />
        <NumberField
          id={ids.temp}
          label="Temperature"
          help="Empty = the model's own setting. 0 = same answer every time (recommended for mapping). Up to 2."
          value={draft.gemmaTemperature}
          step={0.1}
          placeholder="model default"
          error={errors.gemmaTemperature}
          onChange={(v) => setDraft({ ...draft, gemmaTemperature: v })}
        />
        <span className="text-[11px] text-muted">OpenAI and Anthropic limits are set in backend/.env.</span>
      </Card>

      <div className="flex gap-2">
        <Button type="submit" variant="primary" className="flex-1">Save</Button>
        <Button className="flex-1" onClick={onTest}>Test connection</Button>
      </div>
      <p role="status" aria-live="polite" className="m-0 min-h-[16px] text-[12px] text-pass">{saved ? 'Saved.' : ''}</p>

      <Card className="flex flex-col gap-2">
        <h3 className="m-0 text-[12px] font-semibold">Local backend</h3>
        <Row label="Status">
          {backend.kind === 'ok' ? <Badge tone="pass">Connected</Badge>
            : backend.kind === 'checking' ? <Badge>Checking</Badge>
            : backend.kind === 'unauthorized' ? <Badge tone="fail">Unauthorized</Badge>
            : backend.kind === 'offline' ? <Badge tone="fail">Offline</Badge>
            : <Badge tone="fail">Error</Badge>}
        </Row>
        <Row label="Backend version">{health ? health.version : '—'}</Row>
        <Row label="Playwright in workspace">{health ? health.playwright ?? 'not found' : '—'}</Row>
        <Row label="Claude Code CLI">{health ? health.claudeCli ?? 'not found' : '—'}</Row>
      </Card>
    </form>
  );
}

function NumberField({
  id,
  label,
  help,
  value,
  step,
  placeholder,
  error,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  value: number | null;
  step: number;
  placeholder?: string;
  error?: string | undefined;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[12px] font-semibold">{label}</label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        className={inputCls + ' font-mono'}
        value={value === null || Number.isNaN(value) ? '' : value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.trim() === '' ? null : Number(e.target.value))}
        aria-invalid={!!error}
        aria-describedby={`${id}-help${error ? ` ${id}-err` : ''}`}
      />
      <span id={`${id}-help`} className="text-[11px] text-muted">{help}</span>
      {error && <span id={`${id}-err`} className="text-[11px] text-fail">{error}</span>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[12px]">
      <span className="text-muted">{label}</span>
      <span className="font-mono text-[11px]">{children}</span>
    </div>
  );
}
