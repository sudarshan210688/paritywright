import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildExport } from '../../src/sidepanel/export';
import { lit, pageLocator, slugify, uiStepCode, Secrets } from '../../src/sidepanel/export/common';
import { zipBundle } from '../../src/sidepanel/export/zip';
import type { Mapping, Session, Step } from '../../src/shared/types';

const base = JSON.parse(readFileSync(resolve(__dirname, '../fixtures/session.addToBag.json'), 'utf8')) as Session;
const AT = new Date('2026-12-11T10:00:00Z');

function mapped(): Session {
  const s = structuredClone(base);
  const m = (stepId: string, tool: string | null, input: unknown, confirmed = true): Mapping => ({
    stepId, tool, input, confidence: 0.9, reason: `reason ${stepId}`, model: 'gemma', confirmed,
  });
  s.mappings = [
    m('s1', null, null),
    m('s2', 'get_product', { product_id: 'gid://shopify/Product/9100000000001' }),
    m('s3', null, null),
    m('s4', 'create_cart', { cart: { line_items: [{ item: { id: 'gid://shopify/ProductVariant/50000000000101' }, quantity: 1 }] } }),
    m('s5', null, null),
  ];
  s.parityPairs = [{ assertStepId: 's5', readTool: 'get_cart', resultPath: 'structuredContent.item_count' }];
  return s;
}

const file = (b: ReturnType<typeof buildExport>, path: string) => b.files.find((f) => f.path === path)!.content;

describe('buildExport', () => {
  const b = buildExport(mapped(), AT);

  it('names files after the journey', () => {
    expect(b.slug).toBe('add-to-bag-nova-x1-5g');
    expect(b.files.map((f) => f.path)).toEqual([
      'add-to-bag-nova-x1-5g.ui.spec.ts',
      'add-to-bag-nova-x1-5g.webmcp.spec.ts',
      'add-to-bag-nova-x1-5g.parity.spec.ts',
      'contract.json',
      'contract.spec.ts',
      '.mcp.json',
      'replay-prompt.md',
      'playwright.config.ts',
      'tsconfig.json',
      'README.md',
    ]);
  });

  it('UI spec replays the steps', () => {
    expect(file(b, 'add-to-bag-nova-x1-5g.ui.spec.ts')).toMatchSnapshot();
  });

  it('WebMCP spec calls confirmed tools in order and reads state back', () => {
    const w = file(b, 'add-to-bag-nova-x1-5g.webmcp.spec.ts');
    expect(w).toMatchSnapshot();
    expect(w.indexOf("callTool('get_product'")).toBeLessThan(w.indexOf("callTool('create_cart'"));
    expect(w).toContain("await page.goto('http://localhost:5173/p/nova-x1-5g');");
    expect(w).toContain("const state = await page.webmcp.callTool('get_cart', {});");
  });

  it('parity spec compares the UI with the tool result at the assert step', () => {
    const p = file(b, 'add-to-bag-nova-x1-5g.parity.spec.ts');
    expect(p).toMatchSnapshot();
    expect(p).toContain("pick(read1, 'structuredContent.item_count')");
    expect(p).toContain("await expect(page.getByRole('button', { name: 'Bag (1)' })).toContainText(String(value1), { useInnerText: true });");
  });

  it('contract lists every tool with recorded samples', () => {
    const c = JSON.parse(file(b, 'contract.json'));
    expect(c.contract).toBe('paritywright/webmcp-contract@1');
    expect(c.tools.map((t: { name: string }) => t.name)).toEqual(['get_product', 'create_cart', 'get_cart']);
    expect(c.tools[0].samples[0].input).toEqual({ product_id: 'gid://shopify/Product/9100000000001' });
    expect(file(b, 'contract.spec.ts')).toMatchSnapshot();
  });

  it('DevTools MCP kit turns on WebMCP and pins the server', () => {
    const mcp = JSON.parse(file(b, '.mcp.json'));
    expect(mcp.mcpServers['chrome-devtools'].args).toEqual([
      '-y', 'chrome-devtools-mcp@1.16.0', '--categoryExperimentalWebmcp', '--chrome-arg=--enable-features=WebMCP', '--isolated',
    ]);
    const prompt = file(b, 'replay-prompt.md');
    expect(prompt).toContain('list_webmcp_tools');
    expect(prompt).toContain('"tool": "create_cart"');
  });

  it('Playwright config enables WebMCP', () => {
    expect(file(b, 'playwright.config.ts')).toContain("launchOptions: { args: ['--enable-features=WebMCP'] }");
  });

  it('warns when nothing is confirmed and leaves unconfirmed mappings out', () => {
    const s = mapped();
    s.mappings = s.mappings.map((m) => ({ ...m, confirmed: false }));
    s.parityPairs = [];
    const x = buildExport(s, AT);
    expect(x.files.some((f) => f.path.endsWith('.parity.spec.ts'))).toBe(false);
    expect(x.warnings.join(' ')).toContain('not confirmed');
    expect(file(x, 'add-to-bag-nova-x1-5g.webmcp.spec.ts')).not.toContain('callTool(');
  });

  it('zips under one folder', () => {
    const entries = unzipSync(zipBundle(b));
    expect(Object.keys(entries)).toContain('add-to-bag-nova-x1-5g/contract.json');
    expect(strFromU8(entries['add-to-bag-nova-x1-5g/.mcp.json']!)).toContain('chrome-devtools-mcp');
  });
});

describe('step code', () => {
  const step = (over: Partial<Step>): Step => ({ id: 'x', seq: 1, frameId: 0, action: 'click', url: 'u', ts: 0, locator: { strategy: 'role', value: "getByRole('button', { name: 'Go' })", alternates: [] }, ...over });

  it('reads masked fills from environment variables', () => {
    const secrets = new Secrets();
    const code = uiStepCode(step({ action: 'fill', value: '{{SECRET}}' }), secrets, false);
    expect(code[1]).toBe("await page.getByRole('button', { name: 'Go' }).fill(process.env.PARITYWRIGHT_SECRET_1 ?? '');");
    expect(secrets.list()).toEqual(['PARITYWRIGHT_SECRET_1']);
  });

  it('escapes values safely', () => {
    expect(lit("it's\n\\")).toBe("'it\\'s\\n\\\\'");
    const code = uiStepCode(step({ action: 'fill', value: "O'Brien" }), new Secrets(), false);
    expect(code[1]).toContain(".fill('O\\'Brien')");
  });

  it('turns later navigations into URL checks', () => {
    expect(uiStepCode(step({ action: 'navigate', url: 'http://x/p', navCause: 'history', locator: undefined }), new Secrets(), false)[1]).toBe(
      "await expect(page).toHaveURL('http://x/p');",
    );
    expect(uiStepCode(step({ action: 'navigate', url: 'http://x/', navCause: 'start', locator: undefined }), new Secrets(), true)[1]).toBe('await page.goto(START_URL);');
  });

  it('refuses a locator that is not Playwright code', () => {
    expect(() => pageLocator(step({ locator: { strategy: 'css', value: 'evil(); getByRole(', alternates: [] } }))).toThrow();
    // Recordings made before the fix: an empty selector becomes the page body.
    expect(pageLocator(step({ locator: { strategy: 'css', value: 'locator("")', alternates: [] } }))).toBe('page.locator("body")');
    expect(pageLocator(step({ locator: { strategy: 'css', value: "locator('')", alternates: [] } }))).toBe('page.locator("body")');
  });

  it('slugifies names', () => {
    expect(slugify('Add to bag — Nova X1 5G!')).toBe('add-to-bag-nova-x1-5g');
    expect(slugify('???')).toBe('journey');
  });
});
