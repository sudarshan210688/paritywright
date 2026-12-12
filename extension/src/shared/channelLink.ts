import { CHANNEL_EVENT, HELLO_FROM_CS, HELLO_FROM_HOOK, LINKED_EVENT, REQUEST_EVENT } from './channel';

export interface ContentLink {
  /** Stops answering handshakes. */
  stop: () => void;
  /** Sends a JSON string to the hook (a HookRequest). */
  request: (detail: string) => void;
}

/**
 * Content-script side of the private channel (see channel.ts). Call at document_start.
 * `onDetail` receives each JSON string the hook sends.
 */
export function linkFromContent(doc: Document, onDetail: (detail: string) => void): ContentLink {
  const channel = doc.createElement('paritywright-channel');
  let linked = false;
  const sayHello = () => doc.dispatchEvent(new MouseEvent(HELLO_FROM_CS, { relatedTarget: channel }));
  const onHookReady = () => {
    if (!linked) sayHello();
  };
  const stop = () => {
    linked = true;
    doc.removeEventListener(HELLO_FROM_HOOK, onHookReady, true);
  };
  channel.addEventListener(LINKED_EVENT, stop);
  channel.addEventListener(CHANNEL_EVENT, (e) => {
    const detail = (e as CustomEvent<unknown>).detail;
    if (typeof detail === 'string') onDetail(detail);
  });
  doc.addEventListener(HELLO_FROM_HOOK, onHookReady, true);
  sayHello();
  return { stop, request: (detail) => channel.dispatchEvent(new CustomEvent(REQUEST_EVENT, { detail })) };
}

/**
 * Hook side of the private channel. Call at document_start. Messages sent before the link is made are queued (max 500).
 * `onRequest` receives each JSON string the content script sends.
 */
export function linkFromHook(doc: Document, onRequest?: (detail: string) => void): (detail: string) => void {
  let channel: Element | null = null;
  const queue: string[] = [];
  const deliver = (detail: string) => channel?.dispatchEvent(new CustomEvent(CHANNEL_EVENT, { detail }));
  const onHello = (ev: Event) => {
    if (channel) return;
    const node = (ev as MouseEvent).relatedTarget;
    if (!node || typeof (node as Element).dispatchEvent !== 'function' || (node as Element).isConnected) return;
    channel = node as Element;
    doc.removeEventListener(HELLO_FROM_CS, onHello, true);
    if (onRequest) {
      channel.addEventListener(REQUEST_EVENT, (e) => {
        const detail = (e as CustomEvent<unknown>).detail;
        if (typeof detail === 'string') onRequest(detail);
      });
    }
    channel.dispatchEvent(new Event(LINKED_EVENT));
    for (const d of queue.splice(0)) deliver(d);
  };
  doc.addEventListener(HELLO_FROM_CS, onHello, true);
  doc.dispatchEvent(new Event(HELLO_FROM_HOOK));
  return (detail: string) => {
    if (channel) deliver(detail);
    else if (queue.length < 500) queue.push(detail);
  };
}
