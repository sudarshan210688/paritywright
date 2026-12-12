import type { Locator } from '../shared/types';
import { accessibleName, getRole, isHidden, labelText, norm } from './aria';

/** Single-quoted JS string literal. */
export function q(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
}

const MAX_NAME = 80;
const lower = (s: string) => s.toLowerCase();

function allVisible(doc: Document): Element[] {
  return Array.from(doc.body ? doc.body.querySelectorAll('*') : []).filter((e) => !isHidden(e));
}

interface Candidate {
  strategy: Locator['strategy'];
  code: string;
}

function roleCandidate(el: Element, pool: Element[]): Candidate | null {
  const role = getRole(el);
  if (!role || role === 'presentation' || role === 'none' || role === 'generic') return null;
  const name = accessibleName(el);
  if (!name || name.length > MAX_NAME) return null;
  const sameRole = pool.filter((e) => getRole(e) === role);
  const names = sameRole.map((e) => accessibleName(e));
  const loose = names.filter((n) => lower(n).includes(lower(name))).length;
  if (loose === 1) return { strategy: 'role', code: `getByRole(${q(role)}, { name: ${q(name)} })` };
  const exact = names.filter((n) => n === name).length;
  if (exact === 1) return { strategy: 'role', code: `getByRole(${q(role)}, { name: ${q(name)}, exact: true })` };
  return null;
}

const isControl = (e: Element) => ['input', 'select', 'textarea'].includes(e.tagName.toLowerCase());

function labelCandidate(el: Element, pool: Element[]): Candidate | null {
  if (!isControl(el)) return null;
  const label = labelText(el);
  if (!label || label.length > MAX_NAME) return null;
  const matches = pool.filter((e) => isControl(e) && lower(labelText(e)).includes(lower(label))).length;
  if (matches === 1) return { strategy: 'label', code: `getByLabel(${q(label)})` };
  const exact = pool.filter((e) => isControl(e) && labelText(e) === label).length;
  return exact === 1 ? { strategy: 'label', code: `getByLabel(${q(label)}, { exact: true })` } : null;
}

function placeholderCandidate(el: Element, pool: Element[]): Candidate | null {
  const ph = norm(el.getAttribute('placeholder'));
  if (!ph || ph.length > MAX_NAME) return null;
  const matches = pool.filter((e) => lower(norm(e.getAttribute('placeholder'))).includes(lower(ph))).length;
  return matches === 1 ? { strategy: 'placeholder', code: `getByPlaceholder(${q(ph)})` } : null;
}

/** Elements whose text contains `text` and that have no child element also containing it (Playwright picks the deepest). */
function deepestWithText(pool: Element[], text: string): Element[] {
  const t = lower(text);
  const hits = pool.filter((e) => lower(norm(e.textContent)).includes(t));
  return hits.filter((e) => !Array.from(e.children).some((c) => lower(norm(c.textContent)).includes(t)));
}

function textCandidate(el: Element, pool: Element[]): Candidate | null {
  const text = norm(el.textContent);
  if (!text || text.length > MAX_NAME) return null;
  const hits = deepestWithText(pool, text);
  if (hits.length === 1 && (hits[0] === el || el.contains(hits[0]!))) return { strategy: 'text', code: `getByText(${q(text)})` };
  return null;
}

function testIdCandidate(el: Element): Candidate | null {
  const id = el.getAttribute('data-testid');
  if (!id) return null;
  return el.ownerDocument.querySelectorAll(`[data-testid="${cssString(id)}"]`).length === 1
    ? { strategy: 'testid', code: `getByTestId(${q(id)})` }
    : null;
}

function cssString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** CSS identifier escape (CSS.escape is not available everywhere). */
export function cssIdent(s: string): string {
  return s.replace(/^-?\d/, (m) => `\\3${m.slice(-1)} `).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
}

/** A CSS selector that matches only `el`: #id if unique, else a short tag:nth-of-type path. */
export function cssPath(el: Element): string {
  const doc = el.ownerDocument;
  // The page background (<html>) has no path of its own below the root: name it, never return "".
  if (el === doc.documentElement) return 'html';
  const id = el.getAttribute('id');
  if (id && doc.querySelectorAll(`#${cssIdent(id)}`).length === 1) return `#${cssIdent(id)}`;
  const parts: string[] = [];
  for (let n: Element | null = el; n && n !== doc.documentElement; n = n.parentElement) {
    const nid = n.getAttribute('id');
    if (n !== el && nid && doc.querySelectorAll(`#${cssIdent(nid)}`).length === 1) {
      parts.unshift(`#${cssIdent(nid)}`);
      break;
    }
    const tag = n.tagName.toLowerCase();
    const parent: Element | null = n.parentElement;
    const sameTag = parent ? Array.from(parent.children).filter((c) => c.tagName === n!.tagName) : [];
    parts.unshift(sameTag.length > 1 ? `${tag}:nth-of-type(${sameTag.indexOf(n) + 1})` : tag);
    const sel = parts.join(' > ');
    if (doc.querySelectorAll(sel).length === 1) return sel;
  }
  return parts.join(' > ') || el.tagName.toLowerCase();
}

/**
 * Builds an accessibility-first Playwright locator for `el`:
 * getByRole → getByLabel → getByPlaceholder → getByText → getByTestId → CSS.
 * Only locators that match exactly one visible element are used; up to two more are kept as alternates.
 */
export function buildLocator(el: Element): Locator {
  const pool = allVisible(el.ownerDocument);
  const found: Candidate[] = [];
  for (const make of [roleCandidate, labelCandidate, placeholderCandidate, textCandidate]) {
    const c = make(el, pool);
    if (c) found.push(c);
  }
  const tid = testIdCandidate(el);
  if (tid) found.push(tid);
  const css: Candidate = { strategy: 'css', code: `locator(${q(cssPath(el))})` };
  const primary = found[0] ?? css;
  const alternates = [...found.slice(1), ...(found.length ? [css] : [])].slice(0, 2).map((c) => c.code);
  return { strategy: primary.strategy, value: primary.code, alternates };
}
