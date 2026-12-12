import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { AGENT_TOOLS } from '../src/routes/run.js';
import type { RunOptions, RunResult } from '../src/runner.js';

function workspace(withPlaywright = true): string {
  const ws = mkdtempSync(join(tmpdir(), 'pw-ws-'));
  if (withPlaywright) {
    mkdirSync(join(ws, 'node_modules', '@playwright', 'test'), { recursive: true });
    writeFileSync(join(ws, 'node_modules', '@playwright', 'test', 'cli.js'), '');
  }
  return ws;
}

const cfg = (ws: string): Config => ({
  PORT: 4317, TOKEN: 'test-token-123456', EXTENSION_ID: 'abcdefghijklmnopabcdefghijklmnop', WORKSPACE_DIR: ws, LLM_PROVIDER: 'openai',
  OPENAI_BASE_URL: 'https://api.openai.com/v1', ANTHROPIC_BASE_URL: 'https://api.anthropic.com/v1', CLAUDE_BIN: 'claude', RUN_TIMEOUT_MS: 300_000, SERVE_FIXTURES: '0', OPENAI_MAX_TOKENS: 8192, OPENAI_TEMPERATURE: 'none', ANTHROPIC_MAX_TOKENS: 8192, ANTHROPIC_TEMPERATURE: 0, LLM_TIMEOUT_MS: 120_000,
});
const health = { version: 't', playwright: async () => null, claudeCli: async () => null };
const report = readFileSync(resolve(__dirname, 'fixtures/pw-report.json'), 'utf8');
const files = [
  { path: 'fixture-shop.ui.spec.ts', content: '// ui' },
  { path: 'fixture-shop.webmcp.spec.ts', content: '// webmcp' },
  { path: 'fixture-shop.parity.spec.ts', content: '// parity' },
  { path: 'contract.spec.ts', content: '// contract' },
  { path: 'playwright.config.ts', content: '// config' },
  { path: '.mcp.json', content: '{}' },
  { path: 'replay-prompt.md', content: '# replay' },
];
const ok = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '', timedOut: false, durationMs: 1200 });
const post = (app: ReturnType<typeof createApp>, path: string, body: unknown) =>
  request(app).post(path).set('Host', '127.0.0.1:4317').set('x-token', 'test-token-123456').send(body as object);

describe('POST /run', () => {
  it('writes the files, runs Playwright with the JSON reporter and summarises the report', async () => {
    const ws = workspace();
    const run = vi.fn(async (_cmd: string, _args: string[], opts: RunOptions) => {
      writeFileSync(opts.env!.PLAYWRIGHT_JSON_OUTPUT_NAME!, report);
      return ok();
    });
    const res = await post(createApp(cfg(ws), health, { run }), '/run', { journey: 'fixture-shop', files });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.results.map((r: { output: string; status: string }) => `${r.output}:${r.status}`)).toEqual([
      'ui:passed', 'webmcp:passed', 'parity:passed', 'contract:passed',
    ]);
    const [cmd, args, opts] = run.mock.calls[0]!;
    expect(cmd).toBe(process.execPath);
    expect(args).toEqual([join(ws, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', '-c', join(ws, 'fixture-shop', 'playwright.config.ts'), '--reporter=json']);
    expect(opts.cwd).toBe(join(ws, 'fixture-shop'));
    expect(readFileSync(join(ws, 'fixture-shop', 'replay-prompt.md'), 'utf8')).toBe('# replay');
  });

  it('runs only the chosen spec files and reports only those', async () => {
    const ws = workspace();
    const run = vi.fn(async (_cmd: string, _args: string[], opts: RunOptions) => {
      writeFileSync(opts.env!.PLAYWRIGHT_JSON_OUTPUT_NAME!, report);
      return ok();
    });
    const res = await post(createApp(cfg(ws), health, { run }), '/run', { journey: 'fixture-shop', files, only: ['fixture-shop.ui.spec.ts', 'contract.spec.ts'] });
    expect(res.status).toBe(200);
    expect(res.body.results.map((r: { output: string }) => r.output)).toEqual(['ui', 'contract']);
    const args = run.mock.calls[0]![1];
    expect(args.slice(1, 4)).toEqual(['test', 'fixture-shop\\.ui\\.spec\\.ts$', 'contract\\.spec\\.ts$']);
  });

  it('refuses an only list that names files outside the export', async () => {
    const res = await post(createApp(cfg(workspace()), health, { run: vi.fn() }), '/run', { journey: 'x', files, only: ['../evil.spec.ts'] });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('only must name spec files');
  });

  it('asks to install Playwright when it is missing from the workspace', async () => {
    const res = await post(createApp(cfg(workspace(false)), health, { run: vi.fn() }), '/run', { journey: 'x', files });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/npm i -D @playwright\/test@1.66.0/);
  });

  it('rejects path traversal in the journey or file names, writing nothing', async () => {
    const ws = workspace();
    const run = vi.fn();
    const app = createApp(cfg(ws), health, { run });
    expect((await post(app, '/run', { journey: '..', files })).status).toBe(400);
    expect((await post(app, '/run', { journey: 'ok', files: [{ path: '../evil.ts', content: 'x' }] })).status).toBe(400);
    expect((await post(app, '/run', { journey: 'ok', files: [{ path: 'run.sh', content: 'x' }] })).status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('returns the log when Playwright produced no report', async () => {
    const run = vi.fn(async () => ({ code: 1, stdout: '', stderr: 'Error: Cannot find module', timedOut: false, durationMs: 5 }));
    const res = await post(createApp(cfg(workspace()), health, { run }), '/run', { journey: 'x', files });
    expect(res.body.ok).toBe(false);
    expect(res.body.results.every((r: { status: string }) => r.status === 'failed')).toBe(true);
    expect(res.body.log).toContain('Cannot find module');
  });
});

describe('POST /agent-run', () => {
  const claudeOut = (result: string, extra: object = {}) => JSON.stringify({ type: 'result', result, is_error: false, total_cost_usd: 0.0123, duration_ms: 4567, ...extra });

  it('runs Claude Code with the kit, only the DevTools WebMCP tools, and parses the answer', async () => {
    const answer = { status: 'pass', steps: [{ order: 1, tool: 'create_cart', ok: true }], finalState: { item_count: 1 } };
    const run = vi.fn(async () => ok(claudeOut('```json\n' + JSON.stringify(answer) + '\n```')));
    const ws = workspace();
    const res = await post(createApp(cfg(ws), health, { run }), '/agent-run', { journey: 'fixture-shop', files });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'pass', steps: answer.steps, finalState: answer.finalState, costUsd: 0.0123, durationMs: 4567 });
    const [cmd, args, opts] = run.mock.calls[0] as unknown as [string, string[], RunOptions];
    expect(cmd).toBe('claude');
    expect(args).toEqual(['-p', '--output-format', 'json', '--mcp-config', '.mcp.json', '--strict-mcp-config', '--allowedTools', AGENT_TOOLS.join(',')]);
    expect(opts.input).toBe('# replay');
    expect(opts.cwd).toBe(join(ws, 'fixture-shop'));
  });

  it('explains a missing CLI', async () => {
    const run = vi.fn(async () => ({ code: null, stdout: '', stderr: 'spawn claude ENOENT', timedOut: false, durationMs: 1 }));
    const res = await post(createApp(cfg(workspace()), health, { run }), '/agent-run', { journey: 'x', files });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Claude Code CLI not found/);
  });

  it('reports a CLI error such as not being signed in', async () => {
    const run = vi.fn(async () => ok(claudeOut('Invalid API key · Please run /login', { is_error: true })));
    const res = await post(createApp(cfg(workspace()), health, { run }), '/agent-run', { journey: 'x', files });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/Please run \/login/);
  });

  it('rejects an answer that is not the pass/fail JSON', async () => {
    const run = vi.fn(async () => ok(claudeOut('All good!')));
    const res = await post(createApp(cfg(workspace()), health, { run }), '/agent-run', { journey: 'x', files });
    expect(res.status).toBe(502);
    expect(res.body.raw).toBe('All good!');
  });

  it('needs the kit files', async () => {
    const res = await post(createApp(cfg(workspace()), health, { run: vi.fn() }), '/agent-run', { journey: 'x', files: files.slice(0, 2) });
    expect(res.status).toBe(400);
  });
});
