/**
 * report.html — one self-contained file (inline CSS and logo, no scripts, no network) with the last test run and
 * agent run of a recording. Opens offline in any browser. Pure: same input → same HTML.
 */
import type { AgentResponse, RunResponse } from '../../shared/schemas';
import type { SavedAgentRun, SavedTestRun, Session } from '../../shared/types';
import { colors, fonts } from '../theme/tokens';

export interface ReportInput {
  session: Session;
  slug: string;
  notes: string[];
  tests?: SavedTestRun;
  agent?: SavedAgentRun;
  generatedAt: Date;
  versions?: { chrome?: string | null; playwright?: string | null; claudeCli?: string | null; extension?: string };
}

const OUTPUT_NAME: Record<RunResponse['results'][number]['output'], string> = {
  ui: 'UI spec',
  webmcp: 'WebMCP spec',
  parity: 'Parity spec',
  contract: 'Contract',
};
const OUTPUT_COLOR: Record<RunResponse['results'][number]['output'], string> = {
  ui: colors['beam-ui'],
  webmcp: colors['beam-webmcp'],
  parity: colors['beam-parity'],
  contract: colors['beam-contract'],
};

/** Escapes text for HTML element content and quoted attributes. */
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

function badge(ok: boolean | 'skipped', label?: string): string {
  const [bg, fg, text] = ok === 'skipped' ? [colors.line, colors.muted, 'Skipped'] : ok ? [colors['pass-tint'], colors.pass, 'Pass'] : [colors['fail-tint'], colors.fail, 'Fail'];
  return `<span class="badge" style="background:${bg};color:${fg}">${esc(label ?? text)}</span>`;
}

const LOGO = `<svg width="28" height="28" viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="6" fill="${colors.ink}"/><path d="M4 9.5 H11" stroke="#8C86FF" stroke-width="2.2" stroke-linecap="round"/><path d="M4 16.5 H11" stroke="#2FB8CE" stroke-width="2.2" stroke-linecap="round"/><path d="M13 13 L16.5 17.5 L22.5 8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function testsSection(saved: SavedTestRun): string {
  const run = saved.run;
  const passed = run.results.filter((r) => r.status === 'passed').length;
  const allOk = passed === run.results.length && !run.timedOut;
  const rows = run.results
    .map(
      (r) => `<tr><td><span class="dot" style="background:${OUTPUT_COLOR[r.output]}"></span>${esc(OUTPUT_NAME[r.output])}</td><td class="mono">${esc(r.file)}</td><td>${badge(
        r.status === 'skipped' ? 'skipped' : r.status === 'passed',
      )}</td><td class="num">${r.tests.length}</td><td class="num mono">${secs(r.durationMs)}</td></tr>`,
    )
    .join('');
  const details = run.results
    .map((r) => {
      const tests = r.tests
        .map((t) => `<li><span class="${t.status === 'passed' ? 'ok' : t.status === 'failed' ? 'bad' : 'skip'}">${t.status === 'passed' ? '✓' : t.status === 'failed' ? '✗' : '–'}</span> ${esc(t.title)} <span class="mono muted">${secs(t.durationMs)}</span></li>`)
        .join('');
      return `<details${r.status === 'failed' ? ' open' : ''}><summary><span class="dot" style="background:${OUTPUT_COLOR[r.output]}"></span>${esc(OUTPUT_NAME[r.output])} · <span class="mono">${esc(r.file)}</span> ${badge(
        r.status === 'skipped' ? 'skipped' : r.status === 'passed',
      )}</summary><ul class="tests">${tests || '<li class="muted">No tests reported.</li>'}</ul>${r.error ? `<pre class="err">${esc(r.error)}</pre>` : ''}</details>`;
    })
    .join('');
  return `<section><h2>Playwright tests</h2>
<p class="banner ${allOk ? 'pass' : 'fail'}">${allOk ? '✓' : '✗'} ${passed} of ${run.results.length} passed${run.timedOut ? ' · timed out' : ''} · ${secs(run.durationMs)} · run ${esc(when(saved.at))}</p>
<table><thead><tr><th>Output</th><th>File</th><th>Result</th><th class="num">Tests</th><th class="num">Time</th></tr></thead><tbody>${rows}</tbody></table>
${details}
${run.log ? `<details><summary>Playwright log</summary><pre>${esc(run.log)}</pre></details>` : ''}
<p class="muted small">Files run in <span class="mono">${esc(run.folder)}</span></p></section>`;
}

function paritySection(session: Session): string {
  if (session.parityPairs.length === 0) return '';
  const rows = session.parityPairs
    .map((p) => {
      const step = session.steps.find((s) => s.id === p.assertStepId);
      return `<tr><td class="num">${step?.seq ?? '–'}</td><td>${esc(step?.value ?? step?.locator?.value ?? '')}</td><td class="mono">${esc(p.readTool)}</td><td class="mono">${esc(p.resultPath)}</td></tr>`;
    })
    .join('');
  return `<section><h2>Parity checks</h2><p class="muted">After each assert step, the UI text must contain the value the read-only tool reports.</p>
<table><thead><tr><th class="num">Step</th><th>Asserted text</th><th>Read-only tool</th><th>Result field</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function agentSection(saved: SavedAgentRun): string {
  const a: AgentResponse = saved.agent;
  const okSteps = a.steps.filter((s) => s.ok).length;
  const rows = a.steps
    .map((s, i) => `<tr><td class="num">${s.order ?? i + 1}</td><td class="mono">${esc(s.tool)}</td><td>${badge(s.ok)}</td><td>${esc(s.note ?? '')}</td></tr>`)
    .join('');
  return `<section><h2>Agent run · Chrome DevTools MCP</h2>
<p class="banner ${a.status === 'pass' ? 'pass' : 'fail'}">${a.status === 'pass' ? '✓ Passed' : '✗ Failed'} · ${okSteps} of ${a.steps.length} steps · ${secs(a.durationMs)}${a.costUsd !== undefined ? ` · $${a.costUsd.toFixed(4)}` : ''} · run ${esc(when(saved.at))}</p>
<table><thead><tr><th class="num">#</th><th>Tool</th><th>Result</th><th>Note</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="muted">No steps reported.</td></tr>'}</tbody></table>
${a.finalState !== undefined ? `<details><summary>Final state</summary><pre>${esc(JSON.stringify(a.finalState, null, 2))}</pre></details>` : ''}
<p class="muted small">Files in <span class="mono">${esc(a.folder)}</span></p></section>`;
}

/** The report as one HTML string. */
export function buildReport(input: ReportInput): string {
  const { session, tests, agent, versions = {} } = input;
  const meta: Array<[string, string]> = [
    ['Journey', session.name],
    ['Page', session.startUrl],
    ['Recorded', when(session.startedAt)],
    ['Steps', `${session.steps.length} (${session.steps.filter((s) => s.action === 'assert').length} asserts) · ${session.tools.length} WebMCP tools`],
    ['Report generated', when(input.generatedAt.getTime())],
    ...(versions.chrome ? ([['Chrome', versions.chrome]] as Array<[string, string]>) : []),
    ...(versions.playwright ? ([['Playwright', versions.playwright]] as Array<[string, string]>) : []),
    ...(agent && versions.claudeCli ? ([['Claude Code', versions.claudeCli]] as Array<[string, string]>) : []),
    ...(versions.extension ? ([['ParityWright', versions.extension]] as Array<[string, string]>) : []),
  ];
  const metaRows = meta.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  const notes = input.notes.length ? `<section><h2>Export notes</h2><ul class="notes">${input.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>` : '';
  const empty = !tests && !agent ? '<p class="banner">No run yet: use Run tests or Start agent run, then download the report again.</p>' : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(session.name)} · ParityWright report</title>
<style>
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: ${colors.surface}; color: ${colors.ink}; font: 14px/1.5 ${fonts.body}; }
header { background: ${colors.ink}; color: #fff; padding: 20px 32px 16px; border-bottom: 3px solid; border-image: linear-gradient(90deg, #4F46E5, #0E7490, #2E7D4F, #B45309, #B3261E) 1; }
header .brand { display: flex; align-items: center; gap: 12px; }
header h1 { margin: 0; font-size: 20px; }
header p { margin: 2px 0 0; color: ${colors['on-ink-muted']}; font-size: 13px; }
main { max-width: 960px; margin: 0 auto; padding: 24px 32px 40px; }
section { background: ${colors.card}; border: 1px solid ${colors.line}; border-radius: 12px; padding: 18px 20px; margin-bottom: 16px; }
h2 { margin: 0 0 12px; font-size: 16px; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; }
th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid ${colors.line}; vertical-align: top; }
thead th, .meta th { background: #EEF0F5; font-weight: 600; font-size: 12px; }
.meta th { width: 180px; }
.num { text-align: right; white-space: nowrap; }
.mono, pre, code { font-family: ${fonts.mono}; font-size: 12px; }
.muted { color: ${colors.muted}; }
.small { font-size: 12px; }
.dot { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 8px; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.banner { margin: 0 0 8px; padding: 10px 12px; border-radius: 10px; background: ${colors.surface}; font-weight: 600; }
.banner.pass { background: ${colors['pass-tint']}; color: #1F5A38; }
.banner.fail { background: ${colors['fail-tint']}; color: ${colors.fail}; }
details { border: 1px solid ${colors.line}; border-radius: 10px; padding: 8px 12px; margin: 8px 0; }
summary { cursor: pointer; font-weight: 600; }
ul.tests { margin: 8px 0 0; padding-left: 4px; list-style: none; }
ul.tests li { padding: 2px 0; }
.ok { color: ${colors.pass}; } .bad { color: ${colors.fail}; } .skip { color: ${colors.muted}; }
pre { white-space: pre-wrap; word-break: break-word; background: ${colors.surface}; border-radius: 8px; padding: 10px; margin: 8px 0 0; }
pre.err { background: ${colors['fail-tint']}; color: ${colors.fail}; }
ul.notes { margin: 0; padding-left: 18px; color: ${colors.warn}; }
footer { text-align: center; color: ${colors.muted}; font-size: 12px; padding: 0 0 32px; }
@media print { body { background: #fff; } section { break-inside: avoid; } details { border: 0; } }
</style>
</head>
<body>
<header><div class="brand">${LOGO}<div><h1>ParityWright report</h1><p>One journey. UI and tools, checked together.</p></div></div></header>
<main>
<section><h2>${esc(session.name)}</h2><table class="meta"><tbody>${metaRows}</tbody></table></section>
${empty}
${tests ? testsSection(tests) : ''}
${paritySection(session)}
${agent ? agentSection(agent) : ''}
${notes}
</main>
<footer>Generated by ParityWright · ${esc(input.slug)} · © 2026 Sudarshan Ramanujam. MIT License.</footer>
</body>
</html>
`;
}
