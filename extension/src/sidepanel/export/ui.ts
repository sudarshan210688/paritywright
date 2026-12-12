import type { Session } from '../../shared/types';
import { type ExportFile, header, lit, Secrets, uiStepCode } from './common';
import { Frames } from './frames';

/** <journey>.ui.spec.ts — the recorded journey replayed through the UI. */
export function uiSpec(session: Session, slug: string, generatedAt: Date): ExportFile {
  const secrets = new Secrets();
  const frames = new Frames(session);
  const body = session.steps.flatMap((s, i) => uiStepCode(s, secrets, i === 0, frames));
  if (session.steps[0]?.action !== 'navigate') body.unshift('await page.goto(START_URL);');
  const extra = secrets.list().length ? [`Set before running: ${secrets.list().join(', ')} (masked fields).`] : [];
  const content = [
    header('UI spec', session, generatedAt, extra),
    "import { test, expect } from '@playwright/test';",
    '',
    `const START_URL = ${lit(session.startUrl)};`,
    '',
    `test(${lit(`${session.name} — UI`)}, async ({ page }) => {`,
    ...body.map((l) => `  ${l}`),
    '});',
    '',
  ].join('\n');
  return { path: `${slug}.ui.spec.ts`, content, beam: 'ui' };
}
