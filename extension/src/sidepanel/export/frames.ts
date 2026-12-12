/** Child-frame support for the exporters: iframe paths, UI roots (FrameLocator) and WebMCP targets (Frame). */
import type { FrameHop, FrameInfo, Session } from '../../shared/types';
import { lit, oneLine } from './common';

function cssString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\a ')}"`;
}

/** When the parent could not say which iframe hosts a frame, match the iframe by the path in its src. */
function fallbackHop(url: string): FrameHop {
  try {
    const u = new URL(url);
    const last = u.pathname.split('/').filter(Boolean).pop();
    if (last) return { css: `iframe[src*=${cssString(last)}]` };
  } catch {
    /* not a URL */
  }
  return { css: 'iframe', nth: 0 };
}

export function hopCode(hop: FrameHop): string {
  return `locator(${lit(hop.css)})${hop.nth !== undefined ? `.nth(${hop.nth})` : ''}`;
}

/** [{ css: 'iframe[title="Cart"]' }] as TypeScript. */
export function pathCode(path: FrameHop[]): string {
  return `[${path.map((h) => `{ css: ${lit(h.css)}${h.nth !== undefined ? `, nth: ${h.nth}` : ''} }`).join(', ')}]`;
}

/** Helper pasted into specs that call tools inside iframes. */
export const CHILD_FRAME = `/** Finds a child frame by the chain of iframes recorded from the main frame; optionally waits until it registers a tool. */
async function childFrame(page: Page, path: ReadonlyArray<{ css: string; nth?: number }>, tool?: string): Promise<Frame> {
  let frame = page.mainFrame();
  for (const hop of path) {
    const handle = await frame.locator(hop.css).nth(hop.nth ?? 0).elementHandle();
    const child = await handle.contentFrame();
    if (!child) throw new Error(\`No frame inside \${hop.css}\`);
    await child.waitForLoadState();
    frame = child;
  }
  if (tool) {
    await expect
      .poll(async () => (await frame.webmcp.tools()).map((t) => t.name), { message: \`\${tool} is registered in the frame\` })
      .toContain(tool);
  }
  return frame;
}`;

/** Resolves recorded frame ids into iframe paths and numbers the frames a spec uses (FRAME_1, FRAME_2, …). */
export class Frames {
  private infos: Map<number, FrameInfo>;
  private consts = new Map<string, { name: string; path: FrameHop[]; url: string }>();
  /** Frame ids whose iframe could not be located while recording (exported with a src match). */
  readonly guessed = new Set<number>();

  constructor(private session: Session) {
    this.infos = new Map((session.frames ?? []).map((f) => [f.frameId, f]));
  }

  info(frameId: number): FrameInfo | undefined {
    return this.infos.get(frameId);
  }

  /** Main frame → [], child frame → hops from the main frame down. */
  path(frameId: number): FrameHop[] {
    const hops: FrameHop[] = [];
    let id = frameId;
    for (let depth = 0; id !== 0 && depth < 10; depth++) {
      const info = this.infos.get(id);
      const url = info?.url ?? this.urlFromRecording(id);
      if (!info?.hop) this.guessed.add(frameId);
      hops.unshift(info?.hop ?? fallbackHop(url));
      id = info ? info.parentFrameId : 0;
    }
    return hops;
  }

  private urlFromRecording(frameId: number): string {
    return this.session.steps.find((s) => s.frameId === frameId)?.url ?? this.session.tools.find((t) => t.frameId === frameId)?.url ?? '';
  }

  /** The main page URL for something that happened in this frame. */
  pageUrl(frameId: number, fallback: string): string {
    if (frameId === 0) return fallback;
    return this.infos.get(frameId)?.pageUrl || fallback;
  }

  /** Root for UI locators: page, or page.locator(iframe).contentFrame()… */
  root(frameId: number): string {
    return ['page', ...this.path(frameId).map((h) => `${hopCode(h)}.contentFrame()`)].join('.');
  }

  /** Name of the constant holding this frame's path (declared by declarations()). */
  constName(frameId: number): string {
    const path = this.path(frameId);
    const key = JSON.stringify(path);
    let c = this.consts.get(key);
    if (!c) {
      c = { name: `FRAME_${this.consts.size + 1}`, path, url: this.info(frameId)?.url ?? this.urlFromRecording(frameId) };
      this.consts.set(key, c);
    }
    return c.name;
  }

  /** Expression for a WebMCP target: page, or (await childFrame(page, FRAME_n, tool)). */
  target(frameId: number, tool?: string): string {
    if (frameId === 0) return 'page';
    return `(await childFrame(page, ${this.constName(frameId)}${tool ? `, ${lit(tool)}` : ''}))`;
  }

  get usedChildFrames(): boolean {
    return this.consts.size > 0;
  }

  declarations(): string[] {
    return [...this.consts.values()].map((c) => `/** ${oneLine(c.url || 'child frame', 150)} */\nconst ${c.name} = ${pathCode(c.path)};`);
  }
}
