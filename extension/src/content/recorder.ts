/**
 * Isolated-world content script, document_start, every frame.
 * 1. Links the private channel to the MAIN-world WebMCP hook and forwards its events.
 * 2. While recording, turns trusted user input into steps with accessibility-first locators.
 * 3. In Assert mode, blocks the page's click handling and records an assert step instead.
 * 4. Tells the service worker which iframe element hosts a child frame (frame.locate).
 * 5. After Stop, asks the hook to run this frame's read-only tools once (tools.sample).
 */
import { linkFromContent } from '../shared/channelLink';
import type { SampleResult } from '../shared/channel';
import type { RecordedStep, TabMessage } from '../shared/schemas';
import { labelText, norm } from './aria';
import { locateFrame } from './frames';
import { buildLocator } from './locators';
import { maskValue } from './mask';

/* ------------------------------ messaging ------------------------------ */

function send(msg: unknown): void {
  try {
    chrome.runtime.sendMessage(msg).catch(() => undefined);
  } catch {
    /* extension reloaded: this page needs a reload */
  }
}

/* ------------------------------ private channel ------------------------------ */

/** Sample requests waiting for the hook's answer, by request id. */
const pendingSamples = new Map<string, (samples: SampleResult[]) => void>();
const SAMPLE_WAIT_MS = 10_000;

const link = linkFromContent(document, (detail) => {
  try {
    const event = JSON.parse(detail) as { type?: unknown; requestId?: unknown; samples?: unknown };
    if (event.type === 'tool.sampled') {
      const done = pendingSamples.get(String(event.requestId));
      pendingSamples.delete(String(event.requestId));
      done?.(Array.isArray(event.samples) ? (event.samples as SampleResult[]) : []);
      return;
    }
    send({ type: 'hook.event', event, url: location.href });
  } catch {
    /* ignore malformed */
  }
});
// Safety net: never answer handshakes once the page's own scripts can run.
document.addEventListener('DOMContentLoaded', link.stop, { once: true });

/** Asks the hook to run these read-only tools once; resolves with [] if it does not answer in time. */
function sampleTools(tools: string[]): Promise<SampleResult[]> {
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingSamples.delete(requestId);
      resolve([]);
    }, SAMPLE_WAIT_MS);
    pendingSamples.set(requestId, (samples) => {
      clearTimeout(timer);
      resolve(samples);
    });
    link.request(JSON.stringify({ type: 'tools.sample', requestId, tools }));
  });
}

/* ------------------------------ recording state ------------------------------ */

let recording = false;
let assertMode = false;

function applyState(s: { recording: boolean; assertMode: boolean }): void {
  recording = s.recording;
  assertMode = s.recording && s.assertMode;
  if (!assertMode) hideOverlay();
  if (!recording) flushAll();
}

chrome.runtime.onMessage.addListener((msg: TabMessage, _sender, sendResponse) => {
  if (!msg) return false;
  if (msg.type === 'recording.state') applyState(msg);
  else if (msg.type === 'frame.locate') sendResponse({ hop: locateFrame(document, msg.url) });
  else if (msg.type === 'tools.sample') {
    void sampleTools(msg.tools).then((samples) => sendResponse({ samples }));
    return true;
  }
  return false;
});
void chrome.runtime
  .sendMessage({ type: 'cs.hello', url: location.href })
  .then((s: unknown) => {
    if (s && typeof s === 'object' && 'recording' in s) applyState(s as { recording: boolean; assertMode: boolean });
  })
  .catch(() => undefined);

function record(action: RecordedStep['action'], el: Element, value?: string): void {
  if (!recording) return;
  const step: RecordedStep = { action, locator: buildLocator(el), url: location.href, ts: Date.now(), ...(value !== undefined ? { value } : {}) };
  send({ type: 'step.recorded', step });
}

/* ------------------------------ fills ------------------------------ */

const FILL_IDLE_MS = 800;
const pending = new Map<Element, ReturnType<typeof setTimeout>>();

const TEXT_TYPES = new Set(['text', 'email', 'search', 'tel', 'url', 'number', 'password', 'date', 'datetime-local', 'month', 'time', 'week', '']);

function isTextField(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && TEXT_TYPES.has((el.getAttribute('type') ?? '').toLowerCase());
}

function fieldValue(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return maskValue(
      { type: el.getAttribute('type'), name: el.getAttribute('name'), id: el.id, autocomplete: el.getAttribute('autocomplete'), label: labelText(el) },
      el.value,
    );
  }
  return (el as HTMLElement).innerText ?? '';
}

function flush(el: Element): void {
  const t = pending.get(el);
  if (t === undefined) return;
  clearTimeout(t);
  pending.delete(el);
  record('fill', el, fieldValue(el));
}

function flushAll(): void {
  for (const el of [...pending.keys()]) flush(el);
}

function editableRoot(t: EventTarget | null): Element | null {
  if (!(t instanceof Element)) return null;
  if (isTextField(t)) return t;
  const ce = t.closest('[contenteditable=""],[contenteditable="true"]');
  return ce;
}

window.addEventListener(
  'input',
  (e) => {
    if (!recording || !e.isTrusted) return;
    const el = editableRoot(e.target);
    if (!el) return;
    clearTimeout(pending.get(el));
    pending.set(el, setTimeout(() => flush(el), FILL_IDLE_MS));
  },
  true,
);

/* ------------------------------ clicks ------------------------------ */

const ACTIONABLE =
  'a[href],button,input[type=button],input[type=submit],input[type=reset],input[type=image],summary,' +
  '[role=button],[role=link],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=switch],[role=treeitem]';

function clickTarget(target: Element): Element | null {
  if (target.closest('label')) {
    const label = target.closest('label')!;
    if (label.control) return null; // the control's change event records it
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) {
    const type = (target.getAttribute('type') ?? '').toLowerCase();
    if (!['button', 'submit', 'reset', 'image'].includes(type)) return null; // fields: fill / change / check
  }
  if (target.closest('[contenteditable=""],[contenteditable="true"]')) return null;
  const hit = target.closest(ACTIONABLE);
  if (hit) return hit;
  let n: Element | null = target;
  for (let i = 0; n && i < 4; i++, n = n.parentElement) {
    if (getComputedStyle(n).cursor === 'pointer') return n;
  }
  return null;
}

let lastSubmitTrigger = 0;

function isSubmitControl(el: Element): boolean {
  if (el instanceof HTMLButtonElement) return (el.getAttribute('type') ?? 'submit').toLowerCase() === 'submit' && !!el.form;
  return el instanceof HTMLInputElement && ['submit', 'image'].includes(el.type) && !!el.form;
}

window.addEventListener(
  'click',
  (e) => {
    if (!recording || !e.isTrusted || assertMode || !(e.target instanceof Element)) return;
    if (isOverlay(e.target)) return;
    const el = clickTarget(e.target);
    if (!el) return;
    flushAll();
    if (isSubmitControl(el)) lastSubmitTrigger = Date.now();
    record('click', el);
  },
  true,
);

/* ------------------------------ change: select, checkbox, radio, field blur ------------------------------ */

window.addEventListener(
  'change',
  (e) => {
    if (!recording || !e.isTrusted || !(e.target instanceof Element)) return;
    const el = e.target;
    if (el instanceof HTMLSelectElement) {
      flushAll();
      const opt = el.selectedOptions[0];
      record('selectOption', el, opt ? norm(opt.label || opt.textContent) : el.value);
      return;
    }
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
      flushAll();
      record(el.checked ? 'check' : 'uncheck', el);
      return;
    }
    if (pending.has(el)) flush(el);
  },
  true,
);

/* ------------------------------ keys and submit ------------------------------ */

window.addEventListener(
  'keydown',
  (e) => {
    if (!recording || !e.isTrusted || e.key !== 'Enter' || !(e.target instanceof Element)) return;
    const el = e.target;
    if (el instanceof HTMLTextAreaElement || !(el instanceof HTMLInputElement) || !isTextField(el)) return;
    flush(el);
    if (el.form) lastSubmitTrigger = Date.now();
    record('press', el, 'Enter');
  },
  true,
);

window.addEventListener(
  'submit',
  (e) => {
    if (!recording || !(e.target instanceof HTMLFormElement)) return;
    if (Date.now() - lastSubmitTrigger < 1000) return; // already recorded as the click or Enter that caused it
    flushAll();
    record('submit', e.target);
  },
  true,
);

/* ------------------------------ assert mode ------------------------------ */

let overlay: HTMLElement | null = null;

function isOverlay(el: Element): boolean {
  return el.tagName.toLowerCase() === 'paritywright-overlay';
}

function showOverlay(target: Element): void {
  if (!overlay) {
    overlay = document.createElement('paritywright-overlay');
    Object.assign(overlay.style, {
      position: 'fixed',
      zIndex: '2147483647',
      pointerEvents: 'none',
      border: '2px solid #B45309',
      background: 'rgba(180, 83, 9, 0.10)',
      borderRadius: '4px',
      boxSizing: 'border-box',
    });
    document.documentElement.appendChild(overlay);
  }
  const r = target.getBoundingClientRect();
  Object.assign(overlay.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}

function hideOverlay(): void {
  if (overlay) overlay.style.display = 'none';
}

for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'auxclick', 'contextmenu']) {
  window.addEventListener(
    type,
    (e) => {
      if (!assertMode || !e.isTrusted) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
}

window.addEventListener(
  'click',
  (e) => {
    if (!assertMode || !e.isTrusted || !(e.target instanceof Element) || isOverlay(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    flushAll();
    // A click on the frame's background (<html>) asserts the whole page body.
    const el = e.target === document.documentElement && document.body ? document.body : e.target;
    const text = norm((el as HTMLElement).innerText ?? el.textContent).slice(0, 200);
    record('assert', el, text);
  },
  true,
);

window.addEventListener(
  'mousemove',
  (e) => {
    if (!assertMode || !(e.target instanceof Element) || isOverlay(e.target)) return;
    showOverlay(e.target);
  },
  true,
);
