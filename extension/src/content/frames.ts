/**
 * Finds the <iframe>/<frame> element that hosts a child frame, given the child's URL, and describes it
 * as a selector the exporters can turn into page.locator(...).contentFrame().
 * Runs in the parent frame's content script; a cross-origin child can only be matched by URL.
 */
import type { FrameHop } from '../shared/types';

/** CSS string literal for attribute selectors. */
export function cssString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\a ')}"`;
}

function noHash(u: string, base: string): string {
  try {
    const x = new URL(u, base);
    x.hash = '';
    return x.href;
  } catch {
    return u;
  }
}

function originPath(u: string, base: string): string {
  try {
    const x = new URL(u, base);
    return x.origin + x.pathname;
  } catch {
    return u;
  }
}

type FrameEl = HTMLIFrameElement | HTMLFrameElement;

/** Picks the frame element whose src matches the child URL: exact (hash ignored), then origin + path, then the only frame. */
export function findFrameElement(doc: Document, childUrl: string): FrameEl | null {
  const frames = Array.from(doc.querySelectorAll<FrameEl>('iframe, frame'));
  if (frames.length === 0) return null;
  const base = doc.baseURI;
  const src = (f: FrameEl) => f.getAttribute('src') ?? '';
  const exact = frames.filter((f) => src(f) && noHash(src(f), base) === noHash(childUrl, base));
  if (exact.length >= 1) return exact[0]!;
  const loose = frames.filter((f) => src(f) && originPath(src(f), base) === originPath(childUrl, base));
  if (loose.length >= 1) return loose[0]!;
  return frames.length === 1 ? frames[0]! : null;
}

const SIMPLE_ID = /^[A-Za-z][\w-]*$/;

/** Selector for a frame element: title, name, id, src — the first that is unique — else the tag with an index. */
export function frameHopFor(el: FrameEl): FrameHop {
  const doc = el.ownerDocument;
  const tag = el.tagName.toLowerCase();
  const unique = (css: string) => {
    try {
      return doc.querySelectorAll(css).length === 1;
    } catch {
      return false;
    }
  };
  const title = el.getAttribute('title')?.trim();
  if (title && unique(`${tag}[title=${cssString(title)}]`)) return { css: `${tag}[title=${cssString(title)}]` };
  const name = el.getAttribute('name');
  if (name && unique(`${tag}[name=${cssString(name)}]`)) return { css: `${tag}[name=${cssString(name)}]` };
  const id = el.id;
  if (id && SIMPLE_ID.test(id) && unique(`#${id}`)) return { css: `#${id}` };
  const src = el.getAttribute('src');
  if (src && unique(`${tag}[src=${cssString(src)}]`)) return { css: `${tag}[src=${cssString(src)}]` };
  const all = Array.from(doc.querySelectorAll(tag));
  return { css: tag, nth: all.indexOf(el) };
}

export function locateFrame(doc: Document, childUrl: string): FrameHop | null {
  const el = findFrameElement(doc, childUrl);
  return el ? frameHopFor(el) : null;
}
