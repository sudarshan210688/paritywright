import type { Session } from '../../shared/types';
import { type ExportFile, header, IS_ERROR, lit, pageLocator, PICK, Secrets, stepComment, uiStepCode } from './common';
import { CHILD_FRAME, Frames } from './frames';

/** <journey>.parity.spec.ts — UI journey; at each assert step with a parity pair, the UI must show what the read-only tool reports. */
export function paritySpec(session: Session, slug: string, generatedAt: Date): ExportFile | null {
  if (session.parityPairs.length === 0) return null;
  const pairs = new Map(session.parityPairs.map((p) => [p.assertStepId, p]));
  const secrets = new Secrets();
  const frames = new Frames(session);
  const body: string[] = [];
  if (session.steps[0]?.action !== 'navigate') body.push('await page.goto(START_URL);');
  let n = 0;
  session.steps.forEach((step, i) => {
    const pair = pairs.get(step.id);
    if (!pair || step.action !== 'assert') {
      body.push(...uiStepCode(step, secrets, i === 0, frames));
      return;
    }
    n++;
    body.push(
      stepComment(step),
      `const read${n} = await ${frames.target(step.frameId, pair.readTool)}.webmcp.callTool(${lit(pair.readTool)}, {});`,
      `expect(isError(read${n}), JSON.stringify(read${n})).toBe(false);`,
      `const value${n} = pick(read${n}, ${lit(pair.resultPath)});`,
      `expect(value${n}, ${lit(`${pair.readTool} → ${pair.resultPath}`)}).not.toBeUndefined();`,
      `await expect(${pageLocator(step, frames)}).toContainText(String(value${n}), { useInnerText: true });`,
    );
  });
  const child = frames.usedChildFrames;
  const content = [
    header('Parity spec', session, generatedAt, [`${session.parityPairs.length} parity check(s): the UI must agree with the WebMCP tool result.`]),
    `import { test, expect${child ? ', type Frame, type Page' : ''} } from '@playwright/test';`,
    '',
    `const START_URL = ${lit(session.startUrl)};`,
    ...(child ? ['', ...frames.declarations()] : []),
    '',
    IS_ERROR,
    '',
    PICK,
    ...(child ? ['', CHILD_FRAME] : []),
    '',
    `test(${lit(`${session.name} — UI and WebMCP agree`)}, async ({ page }) => {`,
    ...body.map((l) => `  ${l.replace(/\n/g, '\n  ')}`),
    '});',
    '',
  ].join('\n');
  return { path: `${slug}.parity.spec.ts`, content, beam: 'parity' };
}
