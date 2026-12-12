import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildExport } from '../../src/sidepanel/export';
import { Frames } from '../../src/sidepanel/export/frames';
import type { Session } from '../../src/shared/types';

/** Recorded in Chrome on backend/fixtures/embedded-widget-demo: cart widget (same-origin iframe) and reviews (cross-origin iframe). */
const base = JSON.parse(readFileSync(resolve(__dirname, '../fixtures/session.embeddedWidgetDemo.json'), 'utf8')) as Session;
const AT = new Date('2026-12-11T10:00:00Z');
const b = buildExport(base, AT);
const file = (path: string) => b.files.find((f) => f.path === path)!.content;

describe('exports for a journey inside iframes', () => {
  it('UI spec reaches steps through the iframe', () => {
    const ui = file('embedded-widget-demo.ui.spec.ts');
    expect(ui).toMatchSnapshot();
    expect(ui).toContain(`page.locator('iframe[title="Cart widget"]').contentFrame().getByRole('button', { name: 'Add to cart' }).click();`);
  });

  it('WebMCP spec calls tools on the iframe that registered them', () => {
    const w = file('embedded-widget-demo.webmcp.spec.ts');
    expect(w).toMatchSnapshot();
    expect(w).toContain(`const FRAME_1 = [{ css: 'iframe[title="Cart widget"]' }];`);
    expect(w).toContain("(await childFrame(page, FRAME_1, 'add_to_cart')).webmcp.callTool('add_to_cart'");
    expect(w).toContain("(await childFrame(page, FRAME_2, 'get_reviews')).webmcp.callTool('get_reviews', {})");
    expect(w).not.toContain('page.webmcp.callTool');
    expect(w).not.toContain('expect.arrayContaining([])');
  });

  it('parity spec reads the iframe tool and checks the iframe text', () => {
    const p = file('embedded-widget-demo.parity.spec.ts');
    expect(p).toMatchSnapshot();
    expect(p).toContain("const read1 = await (await childFrame(page, FRAME_1, 'get_cart')).webmcp.callTool('get_cart', {});");
  });

  it('contract covers main-frame and iframe tools', () => {
    const c = JSON.parse(file('contract.json')) as { tools: Array<{ name: string; frame?: { page: string; path: unknown[] } }> };
    expect(c.tools.map((t) => [t.name, t.frame?.path ?? null])).toEqual([
      ['get_store_info', null],
      ['add_to_cart', [{ css: 'iframe[title="Cart widget"]' }]],
      ['get_cart', [{ css: 'iframe[title="Cart widget"]' }]],
      ['get_reviews', [{ css: 'iframe[title="Reviews"]' }]],
    ]);
    expect(c.tools[3]!.frame!.page).toBe('http://127.0.0.1:4317/fixtures/embedded-widget-demo/');
    const spec = file('contract.spec.ts');
    expect(spec).toMatchSnapshot();
    expect(spec).toContain('const target = tool.frame ? await childFrame(page, tool.frame.path, tool.name) : page.mainFrame();');
  });

  it('agent plan keeps main-frame calls only, and says so', () => {
    expect(file('replay-prompt.md')).toContain('```json\n[]\n```');
    expect(b.warnings.some((w) => w.includes('2 confirmed call(s) inside iframes are left out of the agent plan'))).toBe(true);
  });
});

describe('Frames', () => {
  const nested: Session = {
    ...structuredClone(base),
    frames: [
      { frameId: 5, parentFrameId: 0, url: 'https://shop.example/outer.html', pageUrl: 'https://shop.example/', hop: { css: 'iframe', nth: 1 } },
      { frameId: 9, parentFrameId: 5, url: 'https://pay.example/inner/form.html', pageUrl: 'https://shop.example/', hop: null },
    ],
  };

  it('chains nested iframes and falls back to a src match when a hop is unknown', () => {
    const f = new Frames(nested);
    expect(f.root(9)).toBe(`page.locator('iframe').nth(1).contentFrame().locator('iframe[src*="form.html"]').contentFrame()`);
    expect([...f.guessed]).toEqual([9]);
    expect(f.pageUrl(9, 'x')).toBe('https://shop.example/');
  });

  it('warns about iframes located by src', () => {
    const s = structuredClone(nested);
    s.steps = s.steps.map((st) => (st.frameId === 6 ? { ...st, frameId: 9 } : st));
    expect(buildExport(s, AT).warnings.some((w) => w.includes('could not be located while recording'))).toBe(true);
  });

  it('handles sessions recorded before frames were stored', () => {
    const old = structuredClone(base);
    delete old.frames;
    expect(new Frames(old).root(5)).toBe(`page.locator('iframe[src*="cart.html"]').contentFrame()`);
  });
});
