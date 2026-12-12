import { spawn } from 'node:child_process';

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

export interface RunOptions {
  cwd: string;
  timeoutMs: number;
  env?: NodeJS.ProcessEnv;
  input?: string;
  /** Windows .cmd shims (npx, claude) need a shell. */
  shell?: boolean;
}

const MAX_OUT = 1_000_000;

/** Quotes one argument for cmd.exe when a shell is used on Windows. */
export function quoteWin(arg: string): string {
  if (arg === '') return '""';
  if (!/[\s"&|<>^%(),;=]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

/** Runs a command without a shell where possible; kills the whole process tree on timeout. */
export function runCommand(cmd: string, args: string[], opts: RunOptions): Promise<RunResult> {
  const win = process.platform === 'win32';
  const useShell = !!opts.shell && win;
  const t0 = Date.now();
  return new Promise((resolve) => {
    const child = spawn(useShell ? [cmd, ...args].map(quoteWin).join(' ') : cmd, useShell ? [] : args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      shell: useShell,
      windowsHide: true,
      detached: !win, // own process group on POSIX so the whole tree can be killed
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (d: Buffer) => {
      if (stdout.length < MAX_OUT) stdout += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      if (stderr.length < MAX_OUT) stderr += d.toString();
    });
    const kill = () => {
      timedOut = true;
      if (!child.pid) return;
      if (win) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      else {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }
    };
    const timer = setTimeout(kill, opts.timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}${e.message}`, timedOut, durationMs: Date.now() - t0 });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut, durationMs: Date.now() - t0 });
    });
    if (opts.input !== undefined) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}
