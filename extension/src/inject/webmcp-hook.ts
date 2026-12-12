/**
 * MAIN-world script, document_start, main frame. Reports WebMCP tools and tool calls to the
 * ParityWright content script over a private channel (see shared/channel.ts), and runs read-only
 * tools once when the recording stops (samples for the parity field picker and the contract).
 */
import { linkFromHook } from '../shared/channelLink';
import { installHook } from './hookCore';
import type { HookRequest } from '../shared/channel';

(() => {
  let hook: ReturnType<typeof installHook> | null = null;
  const send = linkFromHook(document, (detail) => {
    let req: HookRequest;
    try {
      req = JSON.parse(detail) as HookRequest;
    } catch {
      return;
    }
    if (req?.type !== 'tools.sample' || !Array.isArray(req.tools) || !hook) return;
    void hook.sample(req.tools.filter((t) => typeof t === 'string').slice(0, 50)).then((samples) =>
      send(JSON.stringify({ type: 'tool.sampled', requestId: String(req.requestId), samples })),
    );
  });
  hook = installHook(window, (e) => send(JSON.stringify(e)));
})();
