import type { Session } from '../../shared/types';
import { confirmedCalls, type ExportFile, Secrets, SECRET, slugify } from './common';
import { configFiles } from './config';
import { contractFiles } from './contract';
import { Frames } from './frames';
import { mcpKit } from './mcpKit';
import { paritySpec } from './parity';
import { uiSpec } from './ui';
import { webmcpSpec } from './webmcp';
import { parityProblems } from '../lib/parityMatch';

export type { ExportFile } from './common';

/** Where an export note matters: the Tests tab (Playwright), the Agent tab (DevTools MCP), or both. */
export type NoteArea = 'tests' | 'agent' | 'both';

export interface ExportNote {
  text: string;
  area: NoteArea;
}

export interface ExportBundle {
  slug: string;
  files: ExportFile[];
  /** Every note as plain text (same order as `notes`). */
  warnings: string[];
  notes: ExportNote[];
}

/** Every output for one session. Pure: same session + date → same files. */
export function buildExport(session: Session, generatedAt = new Date()): ExportBundle {
  const slug = slugify(session.name);
  const notes: ExportNote[] = [];
  const note = (text: string, area: NoteArea) => notes.push({ text, area });
  const asserts = new Set(session.steps.filter((s) => s.action === 'assert').map((s) => s.id));
  const unconfirmed = session.mappings.filter((m) => m.tool !== null && !m.confirmed && !asserts.has(m.stepId)).length;
  if (unconfirmed) note(`${unconfirmed} suggested tool mapping(s) are not confirmed and are left out of the WebMCP spec and agent plan.`, 'both');
  if (confirmedCalls(session).length === 0) note('No confirmed tool mappings: the WebMCP spec only checks that tools are registered, and the agent has nothing to call.', 'both');
  const missing = confirmedCalls(session).filter((c) => !c.tool);
  if (missing.length) note(`Confirmed tool(s) not found in the recording: ${missing.map((c) => c.mapping.tool).join(', ')}.`, 'both');
  const inFrames = confirmedCalls(session).filter((c) => c.step.frameId !== 0).length;
  if (inFrames) note(`${inFrames} confirmed call(s) inside iframes are left out of the agent plan: DevTools MCP lists main-frame tools only. The Playwright specs call them through frame.webmcp.`, 'agent');
  const frames = new Frames(session);
  const childIds = new Set([...session.steps, ...session.tools].map((x) => x.frameId).filter((id) => id !== 0));
  for (const id of childIds) frames.path(id);
  if (frames.guessed.size) note(`${frames.guessed.size} iframe(s) could not be located while recording: they are matched by their src in the exports. Give the iframe a title for a stable locator.`, 'tests');
  const listed = session.tools.filter((t) => t.source === 'listed');
  if (listed.length) note(`Calls to ${listed.map((t) => t.name).join(', ')} were not captured (declarative form tools, or registered before ParityWright loaded): the contract has no samples for them.`, 'tests');
  for (const p of parityProblems(session)) note(`Parity check on step ${p.step.seq} will fail: ${p.message}. Fix it in the Map tab.`, 'tests');
  if (session.parityPairs.length === 0) note('No parity checks set: add one on an assert step in the Map tab to get the parity spec.', 'tests');

  const secrets = new Secrets();
  for (const s of session.steps) if (s.action === 'fill' && s.value === SECRET) secrets.nameFor(s);

  const parity = paritySpec(session, slug, generatedAt);
  const files: ExportFile[] = [
    uiSpec(session, slug, generatedAt),
    webmcpSpec(session, slug, generatedAt),
    ...(parity ? [parity] : []),
    ...contractFiles(session, generatedAt),
    ...mcpKit(session),
    ...configFiles(session, slug, secrets.list()),
  ];
  return { slug, files, warnings: notes.map((n) => n.text), notes };
}
