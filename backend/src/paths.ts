import { isAbsolute, join, relative, resolve } from 'node:path';

export class PathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathError';
  }
}

const JOURNEY = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const FILE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,120}$/;
const ALLOWED_EXT = /\.(ts|json|md)$/;

/** Folder for one journey inside WORKSPACE_DIR. The name must be an export slug (lower-case letters, digits, dashes). */
export function journeyDir(workspace: string, journey: string): string {
  if (!JOURNEY.test(journey)) throw new PathError(`Invalid journey name "${journey.slice(0, 80)}": use lower-case letters, digits and dashes.`);
  const root = resolve(workspace);
  const dir = resolve(root, journey);
  const rel = relative(root, dir);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new PathError('Journey folder must be inside WORKSPACE_DIR.');
  return dir;
}

/** A file written by an export: flat name, known extension, no traversal. */
export function exportFilePath(dir: string, name: string): string {
  const ok = name === '.mcp.json' || (FILE.test(name) && !name.includes('..') && ALLOWED_EXT.test(name));
  if (!ok) throw new PathError(`Refusing to write "${name.slice(0, 80)}".`);
  return join(dir, name);
}
