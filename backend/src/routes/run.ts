import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { Config } from '../config.js';
import { exportFilePath, journeyDir, PathError } from '../paths.js';
import { clean, outputOf, summarise, type PwReport } from '../report.js';
import { runCommand } from '../runner.js';
import { extractJson } from './llm.js';

const Files = z
  .array(z.object({ path: z.string().min(1).max(130), content: z.string().max(2_000_000) }))
  .min(1)
  .max(30);
const RunRequest = z.object({
  journey: z.string().min(1).max(60),
  files: Files,
  /** Spec files to run (names from `files`). Absent = every spec. */
  only: z.array(z.string().min(1).max(130)).min(1).max(30).optional(),
});

/** Playwright treats each file argument as a regular expression: escape the name so it matches only that file. */
export const fileArg = (name: string) => `${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;

/** The only DevTools MCP tools the agent may use. */
export const AGENT_TOOLS = ['list_webmcp_tools', 'execute_webmcp_tool', 'navigate_page', 'new_page'].map((t) => `mcp__chrome-devtools__${t}`);

const AgentOutcome = z.object({
  status: z.enum(['pass', 'fail']),
  steps: z.array(z.object({ order: z.number().optional(), tool: z.string(), ok: z.boolean(), note: z.string().optional() })).default([]),
  finalState: z.unknown().optional(),
});

const ClaudeJson = z.object({
  result: z.string().optional(),
  is_error: z.boolean().optional(),
  total_cost_usd: z.number().optional(),
  duration_ms: z.number().optional(),
});

export interface RunDeps {
  run?: typeof runCommand;
}

const playwrightCli = (workspace: string) => join(resolve(workspace), 'node_modules', '@playwright', 'test', 'cli.js');

async function writeFiles(dir: string, files: Array<{ path: string; content: string }>): Promise<void> {
  const targets = files.map((f) => [exportFilePath(dir, f.path), f.content] as const); // validate all names before writing any
  await mkdir(dir, { recursive: true });
  for (const [path, content] of targets) await writeFile(path, content, 'utf8');
}

function fail(res: Response, e: unknown): void {
  if (e instanceof PathError) res.status(400).json({ error: e.message });
  else res.status(500).json({ error: (e as Error).message });
}

/** POST /run and POST /agent-run. One run at a time. */
export function runRouter(config: Config, deps: RunDeps = {}): Router {
  const run = deps.run ?? runCommand;
  const r = Router();
  let busy = false;

  r.post('/run', async (req, res) => {
    const parsed = RunRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Body must be { journey, files: [{ path, content }] }.' });
      return;
    }
    const cli = playwrightCli(config.WORKSPACE_DIR);
    if (!existsSync(cli)) {
      res.status(409).json({
        error: `Playwright is not installed in WORKSPACE_DIR (${config.WORKSPACE_DIR}). In that folder run: npm init -y; npm i -D @playwright/test@1.66.0 ajv@8.20.0 @types/node; npx playwright install chromium`,
      });
      return;
    }
    const allSpecs = parsed.data.files.map((f) => f.path).filter((p) => outputOf(p));
    const only = parsed.data.only;
    if (only && only.some((n) => !allSpecs.includes(n))) {
      res.status(400).json({ error: `only must name spec files in this export: ${allSpecs.join(', ')}.` });
      return;
    }
    if (busy) {
      res.status(409).json({ error: 'Another run is in progress.' });
      return;
    }
    busy = true;
    try {
      const dir = journeyDir(config.WORKSPACE_DIR, parsed.data.journey);
      await writeFiles(dir, parsed.data.files);
      const out = join(dir, 'results.json');
      await rm(out, { force: true });
      const r = await run(process.execPath, [cli, 'test', ...(only ?? []).map(fileArg), '-c', join(dir, 'playwright.config.ts'), '--reporter=json'], {
        cwd: dir,
        timeoutMs: config.RUN_TIMEOUT_MS,
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: out, FORCE_COLOR: '0' },
      });
      let report: PwReport = {};
      try {
        report = JSON.parse(await readFile(out, 'utf8')) as PwReport;
      } catch {
        /* no report: compile error, crash or timeout */
      }
      const results = summarise(report, only ?? allSpecs);
      res.json({
        ok: !r.timedOut && r.code === 0 && results.every((x) => x.status !== 'failed'),
        exitCode: r.code,
        timedOut: r.timedOut,
        durationMs: r.durationMs,
        folder: dir,
        results,
        ...(results.length === 0 || results.every((x) => x.tests.length === 0) ? { log: clean(`${r.stderr}\n${r.stdout}`, 4_000) } : {}),
      });
    } catch (e) {
      fail(res, e);
    } finally {
      busy = false;
    }
  });

  r.post('/agent-run', async (req, res) => {
    const parsed = RunRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Body must be { journey, files: [{ path, content }] }.' });
      return;
    }
    const prompt = parsed.data.files.find((f) => f.path === 'replay-prompt.md');
    if (!prompt || !parsed.data.files.some((f) => f.path === '.mcp.json')) {
      res.status(400).json({ error: 'Agent run needs .mcp.json and replay-prompt.md.' });
      return;
    }
    const allSpecs = parsed.data.files.map((f) => f.path).filter((p) => outputOf(p));
    const only = parsed.data.only;
    if (only && only.some((n) => !allSpecs.includes(n))) {
      res.status(400).json({ error: `only must name spec files in this export: ${allSpecs.join(', ')}.` });
      return;
    }
    if (busy) {
      res.status(409).json({ error: 'Another run is in progress.' });
      return;
    }
    busy = true;
    try {
      const dir = journeyDir(config.WORKSPACE_DIR, parsed.data.journey);
      await writeFiles(dir, parsed.data.files);
      const r = await run(
        config.CLAUDE_BIN,
        ['-p', '--output-format', 'json', '--mcp-config', '.mcp.json', '--strict-mcp-config', '--allowedTools', AGENT_TOOLS.join(',')],
        { cwd: dir, timeoutMs: config.RUN_TIMEOUT_MS, input: prompt.content, shell: true },
      );
      if (r.timedOut) {
        res.status(504).json({ error: `Agent run timed out after ${Math.round(config.RUN_TIMEOUT_MS / 1000)} s.`, durationMs: r.durationMs });
        return;
      }
      if (r.code === null || /not recognized|ENOENT|command not found/i.test(r.stderr)) {
        res.status(409).json({ error: `Claude Code CLI not found ("${config.CLAUDE_BIN}"). Install it and sign in, or set CLAUDE_BIN in backend/.env.` });
        return;
      }
      let cli: z.infer<typeof ClaudeJson>;
      try {
        cli = ClaudeJson.parse(JSON.parse(r.stdout));
      } catch {
        res.status(502).json({ error: 'Claude Code did not return JSON.', log: clean(`${r.stderr}\n${r.stdout}`, 4_000) });
        return;
      }
      if (cli.is_error || !cli.result) {
        res.status(502).json({ error: `Claude Code reported an error: ${clean(cli.result, 400) || 'no result (signed in?)'}`, log: clean(r.stderr, 2_000) });
        return;
      }
      let outcome;
      try {
        outcome = AgentOutcome.parse(extractJson(cli.result));
      } catch {
        res.status(502).json({ error: 'The agent answer is not the expected pass/fail JSON.', raw: clean(cli.result, 4_000) });
        return;
      }
      res.json({
        ...outcome,
        durationMs: cli.duration_ms ?? r.durationMs,
        ...(cli.total_cost_usd !== undefined ? { costUsd: cli.total_cost_usd } : {}),
        folder: dir,
      });
    } catch (e) {
      fail(res, e);
    } finally {
      busy = false;
    }
  });

  return r;
}
