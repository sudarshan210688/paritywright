import type { Session } from '../../shared/types';
import { confirmedCalls, type ExportFile, header, IS_ERROR, json, lit, oneLine, pageUrlOf, readBackTool, sameUrl } from './common';
import { CHILD_FRAME, Frames } from './frames';

/** <journey>.webmcp.spec.ts — the same journey through webmcp.callTool() on the page or the iframe that owns the tool, from confirmed mappings only. */
export function webmcpSpec(session: Session, slug: string, generatedAt: Date): ExportFile {
  const frames = new Frames(session);
  const calls = confirmedCalls(session);
  const readBack = readBackTool(session);

  // Tools the journey needs, grouped by frame; child frames are checked on the page where they were seen.
  const groups = new Map<number, { url: string; names: Set<string> }>();
  const want = (frameId: number, name: string, url: string) => {
    const g = groups.get(frameId) ?? { url, names: new Set<string>() };
    g.names.add(name);
    groups.set(frameId, g);
  };
  for (const c of calls) want(c.step.frameId, c.mapping.tool!, c.step.frameId === 0 ? session.startUrl : pageUrlOf(session, c.step, frames));
  if (readBack) want(readBack.frameId, readBack.name, frames.pageUrl(readBack.frameId, session.startUrl));

  const check: string[] = ['await page.goto(START_URL);'];
  const main = groups.get(0);
  if (main || groups.size === 0) {
    check.push(
      'const names = (await page.webmcp.tools()).map((t) => t.name);',
      `expect(names).toEqual(expect.arrayContaining(${json([...(main?.names ?? [])], '')}));`,
    );
  }
  let at = session.startUrl;
  for (const [frameId, g] of groups) {
    if (frameId === 0) continue;
    if (!sameUrl(g.url, at)) {
      check.push(`await page.goto(${lit(g.url)});`);
      at = g.url;
    }
    const names = [...g.names];
    const c = frames.constName(frameId);
    const v = `frame${c.slice('FRAME_'.length)}`;
    check.push(
      `const ${v} = await childFrame(page, ${c});`,
      `await expect.poll(async () => (await ${v}.webmcp.tools()).map((t) => t.name)).toEqual(expect.arrayContaining(${json(names, '')}));`,
    );
  }

  const body: string[] = ['await page.goto(START_URL);'];
  let current = session.startUrl;
  calls.forEach(({ step, mapping }, i) => {
    body.push('', `// step ${step.seq} (${step.action}${step.frameId !== 0 ? ', in an iframe' : ''}): ${oneLine(mapping.reason, 120)}`);
    const url = pageUrlOf(session, step, frames);
    if (!sameUrl(url, current)) {
      body.push(`await page.goto(${lit(url)});`);
      current = url;
    }
    const v = `r${i + 1}`;
    const input = mapping.input && typeof mapping.input === 'object' ? mapping.input : {};
    body.push(`const ${v} = await ${frames.target(step.frameId, mapping.tool!)}.webmcp.callTool(${lit(mapping.tool!)}, ${json(input, '')});`);
    body.push(`expect(isError(${v}), JSON.stringify(${v})).toBe(false);`);
  });
  if (readBack) {
    body.push('', `// read state back with ${readBack.name}`);
    body.push(`const state = await ${frames.target(readBack.frameId, readBack.name)}.webmcp.callTool(${lit(readBack.name)}, {});`);
    body.push('expect(isError(state), JSON.stringify(state)).toBe(false);');
    body.push(`await test.info().attach(${lit(readBack.name)}, { body: JSON.stringify(state, null, 2), contentType: 'application/json' });`);
  }
  const indent = (lines: string[]) => lines.map((l) => (l ? `    ${l.replace(/\n/g, '\n    ')}` : ''));
  const child = frames.usedChildFrames;

  const content = [
    header('WebMCP spec', session, generatedAt, [
      calls.length ? `${calls.length} confirmed tool call(s).` : 'No confirmed tool mappings: only the tool check runs. Confirm mappings in the Map tab and export again.',
      ...(child ? ['Tools inside iframes are called through frame.webmcp on the iframe that registered them.'] : []),
    ]),
    `import { test, expect${child ? ', type Frame, type Page' : ''} } from '@playwright/test';`,
    '',
    `const START_URL = ${lit(session.startUrl)};`,
    ...(child ? ['', ...frames.declarations()] : []),
    '',
    IS_ERROR,
    ...(child ? ['', CHILD_FRAME] : []),
    '',
    `test.describe(${lit(`${session.name} — WebMCP`)}, () => {`,
    "  test('the page registers the tools this journey uses', async ({ page }) => {",
    ...indent(check),
    '  });',
    ...(calls.length ? ['', "  test('the journey works through WebMCP tools', async ({ page }) => {", ...indent(body), '  });'] : []),
    '});',
    '',
  ].join('\n');
  return { path: `${slug}.webmcp.spec.ts`, content, beam: 'webmcp' };
}
