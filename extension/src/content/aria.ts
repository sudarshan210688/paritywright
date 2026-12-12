/** Minimal ARIA role and accessible-name computation, close to what Playwright's getByRole uses. */

const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

const INPUT_ROLES: Record<string, string> = {
  button: 'button',
  submit: 'button',
  reset: 'button',
  image: 'button',
  checkbox: 'checkbox',
  radio: 'radio',
  range: 'slider',
  number: 'spinbutton',
  search: 'searchbox',
  email: 'textbox',
  tel: 'textbox',
  text: 'textbox',
  url: 'textbox',
  password: 'textbox',
};

export function implicitRole(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  switch (tag) {
    case 'a':
    case 'area':
      return el.hasAttribute('href') ? 'link' : null;
    case 'button':
      return 'button';
    case 'input': {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase();
      if (type === 'hidden') return null;
      if (type === 'password') return null; // no ARIA role; Playwright finds it by label
      return INPUT_ROLES[type] ?? 'textbox';
    }
    case 'textarea':
      return 'textbox';
    case 'select': {
      const multiple = el.hasAttribute('multiple');
      const size = Number(el.getAttribute('size') ?? '0');
      return multiple || size > 1 ? 'listbox' : 'combobox';
    }
    case 'option':
      return 'option';
    case 'img':
      return el.getAttribute('alt') === '' ? 'presentation' : 'img';
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return 'heading';
    case 'li':
      return 'listitem';
    case 'ul':
    case 'ol':
      return 'list';
    case 'nav':
      return 'navigation';
    case 'main':
      return 'main';
    case 'dialog':
      return 'dialog';
    case 'summary':
      return 'button';
    case 'table':
      return 'table';
    case 'tr':
      return 'row';
    case 'td':
      return 'cell';
    case 'th':
      return 'columnheader';
    case 'form':
      return el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') || el.hasAttribute('name') ? 'form' : null;
    default:
      return null;
  }
}

export function getRole(el: Element): string | null {
  const explicit = el.getAttribute('role');
  if (explicit && explicit.trim()) return explicit.trim().split(/\s+/)[0] ?? null;
  return implicitRole(el);
}

/** Roles whose name comes from their content. */
const NAME_FROM_CONTENT = new Set([
  'button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'treeitem',
  'heading', 'cell', 'columnheader', 'rowheader', 'checkbox', 'radio', 'switch', 'tooltip', 'row',
]);

export function isHidden(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.hasAttribute('hidden') || n.getAttribute('aria-hidden') === 'true') return true;
    const view = n.ownerDocument.defaultView;
    if (view) {
      const cs = view.getComputedStyle(n);
      if (cs.display === 'none') return true;
      if (n === el && cs.visibility === 'hidden') return true;
    }
  }
  return false;
}

function textOf(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'script' || tag === 'style' || tag === 'template') return '';
  if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden')) return '';
  const label = el.getAttribute('aria-label');
  if (label && label.trim()) return ` ${label} `;
  if (tag === 'img') return ` ${el.getAttribute('alt') ?? ''} `;
  if (tag === 'input') {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'button' || type === 'submit' || type === 'reset') return ` ${(el as HTMLInputElement).value} `;
  }
  let out = '';
  for (const c of Array.from(el.childNodes)) out += textOf(c);
  const view = el.ownerDocument.defaultView;
  const block = view ? /^(block|flex|grid|list-item|table)/.test(view.getComputedStyle(el).display) : false;
  return block ? ` ${out} ` : out;
}

function labelsText(el: Element): string {
  const labels = (el as HTMLInputElement).labels;
  if (!labels || labels.length === 0) return '';
  return norm(Array.from(labels).map((l) => textOfLabel(l, el)).join(' '));
}

/** Label text without the control's own value. */
function textOfLabel(label: Element, control: Element): string {
  let out = '';
  for (const c of Array.from(label.childNodes)) if (c !== control) out += textOf(c);
  return out;
}

export function labelText(el: Element): string {
  const aria = norm(el.getAttribute('aria-label'));
  if (aria) return aria;
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const doc = el.ownerDocument;
    const t = norm(by.split(/\s+/).map((id) => (doc.getElementById(id) ? textOf(doc.getElementById(id)!) : '')).join(' '));
    if (t) return t;
  }
  return labelsText(el);
}

export function accessibleName(el: Element): string {
  const doc = el.ownerDocument;
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = norm(by.split(/\s+/).map((id) => (doc.getElementById(id) ? textOf(doc.getElementById(id)!) : '')).join(' '));
    if (t) return t;
  }
  const aria = norm(el.getAttribute('aria-label'));
  if (aria) return aria;

  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    if (tag === 'input' && (type === 'button' || type === 'submit' || type === 'reset')) {
      const v = norm((el as HTMLInputElement).value);
      return v || (type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : '');
    }
    if (tag === 'input' && type === 'image') return norm(el.getAttribute('alt'));
    const fromLabel = labelsText(el);
    if (fromLabel) return fromLabel;
    const ph = norm(el.getAttribute('placeholder'));
    if (ph) return ph;
    return norm(el.getAttribute('title'));
  }
  if (tag === 'img') return norm(el.getAttribute('alt')) || norm(el.getAttribute('title'));

  const role = getRole(el);
  if (role && NAME_FROM_CONTENT.has(role)) {
    const t = norm(textOf(el));
    if (t) return t;
  }
  return norm(el.getAttribute('title'));
}

export { norm };
