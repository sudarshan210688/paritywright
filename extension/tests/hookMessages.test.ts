// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { CHANNEL_EVENT, HELLO_FROM_CS, HELLO_FROM_HOOK } from '../src/shared/channel';
import { linkFromContent, linkFromHook } from '../src/shared/channelLink';
import { ContentMessage, HookEventSchema, PanelMessage } from '../src/shared/schemas';

describe('private channel', () => {
  it('links when the content script runs first', () => {
    const got: string[] = [];
    linkFromContent(document, (d) => got.push(d));
    const send = linkFromHook(document);
    send('a');
    expect(got).toEqual(['a']);
  });

  it('links when the hook runs first and delivers queued messages', () => {
    const doc = document.implementation.createHTMLDocument('x');
    const send = linkFromHook(doc);
    send('early');
    const got: string[] = [];
    linkFromContent(doc, (d) => got.push(d));
    send('late');
    expect(got).toEqual(['early', 'late']);
  });

  it('ignores events a page forges on document, and hides the channel after linking', () => {
    const doc = document.implementation.createHTMLDocument('y');
    const got: string[] = [];
    linkFromContent(doc, (d) => got.push(d));
    linkFromHook(doc)('real');

    // A page script trying to get the channel: replay the hook's handshake and listen for the answer.
    let leaked: EventTarget | null = null;
    doc.addEventListener(HELLO_FROM_CS, (e) => {
      leaked = (e as MouseEvent).relatedTarget;
    });
    doc.dispatchEvent(new Event(HELLO_FROM_HOOK));
    expect(leaked).toBeNull();

    // Forged events on the document never reach the content script.
    doc.dispatchEvent(new CustomEvent(CHANNEL_EVENT, { detail: JSON.stringify({ type: 'tool.called' }) }));
    expect(got).toEqual(['real']);
  });
});

describe('message schemas', () => {
  it('accepts a recorded step', () => {
    const r = ContentMessage.safeParse({
      type: 'step.recorded',
      step: { action: 'click', locator: { strategy: 'role', value: "getByRole('button', { name: 'Go' })", alternates: [] }, url: 'http://localhost/', ts: 1 },
    });
    expect(r.success).toBe(true);
  });

  it('rejects a navigate step from a content script (only the service worker records navigation)', () => {
    const r = ContentMessage.safeParse({ type: 'step.recorded', step: { action: 'navigate', locator: { strategy: 'css', value: 'x', alternates: [] }, url: 'u', ts: 1 } });
    expect(r.success).toBe(false);
  });

  it('rejects more than two alternates', () => {
    const r = ContentMessage.safeParse({
      type: 'step.recorded',
      step: { action: 'click', locator: { strategy: 'css', value: 'x', alternates: ['a', 'b', 'c'] }, url: 'u', ts: 1 },
    });
    expect(r.success).toBe(false);
  });

  it('validates hook events', () => {
    expect(HookEventSchema.safeParse({ type: 'tool.unregistered', name: 'x' }).success).toBe(true);
    expect(HookEventSchema.safeParse({ type: 'tool.called', tool: 'x', isError: 'no', ts: 1 }).success).toBe(false);
  });

  it('validates panel messages', () => {
    expect(PanelMessage.safeParse({ type: 'session.start', tabId: 3 }).success).toBe(true);
    expect(PanelMessage.safeParse({ type: 'session.start', tabId: 'x' }).success).toBe(false);
    expect(PanelMessage.safeParse({ type: 'assert.set', on: true }).success).toBe(true);
  });
});
