import type { Session } from '../../shared/types';
import { type ExportFile, header, json, lit } from './common';
import { CHILD_FRAME, Frames } from './frames';

const MAX_SAMPLES = 3;
const MAX_SAMPLE_CHARS = 4_000;

function trimmed(v: unknown): unknown {
  const s = JSON.stringify(v ?? null);
  return s.length <= MAX_SAMPLE_CHARS ? (v ?? null) : { truncated: true, preview: s.slice(0, MAX_SAMPLE_CHARS) };
}

/** contract.json — the page's WebMCP tools as recorded, with sample calls; plus contract.spec.ts that checks the live page against it. */
export function contractFiles(session: Session, generatedAt: Date): ExportFile[] {
  const frames = new Frames(session);
  const seen = new Set<string>();
  const tools = session.tools
    .map((t) => {
      const frame = t.frameId === 0 ? undefined : { url: t.url, page: frames.pageUrl(t.frameId, session.startUrl), path: frames.path(t.frameId) };
      return {
        key: JSON.stringify([t.name, frame?.page, frame?.path]),
        name: t.name,
        description: t.description,
        ...(t.inputSchema !== undefined ? { inputSchema: t.inputSchema } : {}),
        ...(t.annotations ? { annotations: t.annotations } : {}),
        source: t.source,
        ...(frame ? { frame } : {}),
        samples: [
          ...session.toolCalls
            .filter((c) => c.tool === t.name && c.frameId === t.frameId)
            .map((c) => ({ input: c.input, output: trimmed(c.output), isError: c.isError })),
          // Read-only tools run once after Stop: an example even when the journey never called them.
          ...(session.samples ?? [])
            .filter((x) => x.tool === t.name && x.frameId === t.frameId)
            .map((x) => ({ input: {}, output: trimmed(x.output), isError: x.isError, sampledAtStop: true })),
        ].slice(0, MAX_SAMPLES),
      };
    })
    // The same iframe can be seen more than once (new frame id after a navigation): keep the first.
    .filter((t) => !seen.has(t.key) && !!seen.add(t.key))
    .map(({ key: _key, ...t }) => t);
  const child = tools.some((t) => t.frame);
  const contract = {
    contract: 'paritywright/webmcp-contract@1',
    journey: session.name,
    url: session.startUrl,
    recordedAt: new Date(session.startedAt).toISOString(),
    generatedAt: generatedAt.toISOString(),
    tools,
  };

  const spec = [
    header('Contract spec', session, generatedAt, ['Fails when a recorded tool disappears, or its input schema or annotations change, or a recorded input no longer validates.', ...(child ? ['Tools inside iframes are checked through frame.webmcp on their iframe.'] : [])]),
    `import { test, expect${child ? ', type Frame, type Page' : ''} } from '@playwright/test';`,
    "import { Ajv } from 'ajv';",
    '',
    'interface ContractTool {',
    '  name: string;',
    '  description: string;',
    '  inputSchema?: Record<string, unknown>;',
    '  annotations?: { readOnly?: boolean; untrustedContent?: boolean; consequential?: boolean };',
    '  samples: Array<{ input: unknown }>;',
    ...(child ? ['  /** Set for a tool registered inside an iframe: the page that hosts it and the iframe chain from the main frame. */', '  frame?: { page: string; path: Array<{ css: string; nth?: number }> };'] : []),
    '}',
    '',
    '/** Same data as contract.json, kept inline so the spec runs from any folder. */',
    `const contract: { url: string; tools: ContractTool[] } = ${json({ url: contract.url, tools: tools.map(({ name, description, inputSchema, annotations, samples, ...rest }) => ({ name, description, inputSchema, annotations, samples: samples.map((x) => ({ input: x.input })), ...('frame' in rest && rest.frame ? { frame: { page: rest.frame.page, path: rest.frame.path } } : {}) })) }, '')};`,
    ...(child ? ['', CHILD_FRAME] : []),
    '',
    `test.describe(${lit(`${session.name} — WebMCP contract`)}, () => {`,
    '  for (const tool of contract.tools) {',
    ...(child
      ? [
          "    const where = tool.frame ? ` in ${tool.frame.path.map((h) => h.css).join(' > ')}` : '';",
          '    test(`${tool.name}${where} matches the contract`, async ({ page }) => {',
          '      await page.goto(tool.frame?.page ?? contract.url);',
          '      const target = tool.frame ? await childFrame(page, tool.frame.path, tool.name) : page.mainFrame();',
          '      const live = (await target.webmcp.tools()).find((t) => t.name === tool.name);',
        ]
      : [
          '    test(`${tool.name} matches the contract`, async ({ page }) => {',
          '      await page.goto(contract.url);',
          '      const live = (await page.webmcp.tools()).find((t) => t.name === tool.name);',
        ]),
    '      expect(live, `${tool.name} is no longer registered`).toBeDefined();',
    '      expect(live!.inputSchema ?? null, "input schema changed").toEqual(tool.inputSchema ?? null);',
    '      expect(live!.annotations ?? {}, "annotations changed").toEqual(tool.annotations ?? {});',
    '      if (tool.inputSchema) {',
    '        const validate = new Ajv({ strict: false, allErrors: true }).compile(tool.inputSchema);',
    '        for (const sample of tool.samples) expect(validate(sample.input), JSON.stringify(validate.errors)).toBe(true);',
    '      }',
    '    });',
    '  }',
    '});',
    '',
  ].join('\n');
  return [
    { path: 'contract.json', content: `${JSON.stringify(contract, null, 2)}\n`, beam: 'contract' },
    { path: 'contract.spec.ts', content: spec, beam: 'contract' },
  ];
}
