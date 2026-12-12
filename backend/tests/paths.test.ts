import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportFilePath, journeyDir, PathError } from '../src/paths.js';

const ws = resolve('/tmp/ws');

describe('journeyDir', () => {
  it('accepts an export slug', () => {
    expect(journeyDir(ws, 'add-to-bag-nova-x1-5g')).toBe(join(ws, 'add-to-bag-nova-x1-5g'));
  });

  it.each(['..', '../x', '..\\..\\x', 'a/b', 'A-B', '-lead', 'trail-', '', 'x'.repeat(61), 'C:\\temp', '/etc'])('rejects %j', (j) => {
    expect(() => journeyDir(ws, j)).toThrow(PathError);
  });
});

describe('exportFilePath', () => {
  it('accepts export file names', () => {
    for (const f of ['x.ui.spec.ts', 'contract.json', '.mcp.json', 'replay-prompt.md', 'playwright.config.ts', 'README.md'].filter((f) => !f.startsWith('.'))) {
      expect(exportFilePath('/d', f)).toBe(join('/d', f));
    }
  });

  it('accepts .mcp.json (the only dot-file an export has)', () => {
    expect(() => exportFilePath('/d', '.mcp.json')).not.toThrow();
  });

  it.each(['../x.ts', 'a/b.ts', 'a\\b.ts', 'run.sh', 'x.js', 'evil..ts', '.env', 'node_modules'])('rejects %j', (f) => {
    expect(() => exportFilePath('/d', f)).toThrow(PathError);
  });
});
