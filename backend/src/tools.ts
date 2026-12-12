import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Version of @playwright/test installed in the workspace, or null. */
export async function playwrightVersion(workspaceDir: string): Promise<string | null> {
  try {
    const pkg = JSON.parse(await readFile(join(workspaceDir, 'node_modules', '@playwright', 'test', 'package.json'), 'utf8')) as {
      version?: unknown;
    };
    return typeof pkg.version === 'string' ? pkg.version : null;
  } catch {
    return null;
  }
}

let claudeCache: { at: number; value: string | null } | null = null;
const CLAUDE_TTL_MS = 60_000;

/** `claude --version` output, cached for a minute; null if the CLI is not installed. */
export function claudeCliVersion(bin = 'claude', now = Date.now()): Promise<string | null> {
  if (claudeCache && now - claudeCache.at < CLAUDE_TTL_MS) return Promise.resolve(claudeCache.value);
  return new Promise((resolve) => {
    execFile(
      bin,
      ['--version'],
      { timeout: 5_000, shell: process.platform === 'win32', windowsHide: true },
      (err, stdout) => {
        const value = err ? null : stdout.trim().split(/\r?\n/)[0] || null;
        claudeCache = { at: now, value };
        resolve(value);
      },
    );
  });
}
