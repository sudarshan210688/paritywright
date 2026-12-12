/**
 * Private channel between the MAIN-world hook and the isolated content script.
 *
 * At document_start (before any page script runs) the content script creates a detached element
 * and hands it to the hook inside a synchronous MouseEvent's `relatedTarget`. DOM nodes are shared
 * between worlds, but the page never gets a reference to this detached node, so it cannot listen
 * to or forge events on it. After the first handshake both sides stop answering, so a page that
 * later replays the handshake events gets nothing.
 */
export const HELLO_FROM_CS = 'paritywright:cs-ready';
export const HELLO_FROM_HOOK = 'paritywright:hook-ready';
export const CHANNEL_EVENT = 'paritywright:event';
/** Sent by the hook on the channel node as soon as it is linked; the content script then stops answering handshakes. */
export const LINKED_EVENT = 'paritywright:linked';
/** Sent by the content script on the channel node to ask the hook for something (detail is a JSON HookRequest). */
export const REQUEST_EVENT = 'paritywright:request';

/** Events the hook sends on the private channel (detail is a JSON string). */
export type HookEvent =
  | { type: 'tool.registered'; tool: HookTool; source: 'hook' | 'listed' }
  | { type: 'tool.unregistered'; name: string }
  | { type: 'tool.called'; tool: string; input: unknown; output: unknown; isError: boolean; ts: number }
  | { type: 'tool.sampled'; requestId: string; samples: SampleResult[] };

/** Requests the content script sends to the hook. */
export type HookRequest = { type: 'tools.sample'; requestId: string; tools: string[] };

/** One read-only tool run once with {} after the recording stops. */
export interface SampleResult {
  tool: string;
  output: unknown;
  isError: boolean;
}

export interface HookTool {
  name: string;
  description: string;
  inputSchema?: unknown;
  annotations?: { readOnly?: boolean; untrustedContent?: boolean; consequential?: boolean };
}
