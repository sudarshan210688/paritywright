import { useCallback, useEffect, useState } from 'react';
import type { PanelMessage, AgentResponse, RunResponse } from '../../shared/schemas';
import type { Mapping, ParityPair, Session } from '../../shared/types';

interface Reply {
  ok: boolean;
  error?: string;
  session: Session | null;
  assertMode: boolean;
}

async function call(msg: PanelMessage): Promise<Reply> {
  const r = (await chrome.runtime.sendMessage(msg)) as Reply | undefined;
  return r ?? { ok: false, error: 'No answer from the extension service worker.', session: null, assertMode: false };
}

/** The tab the side panel works on: the active tab of this window (or ?tabId= for automated checks). */
export async function currentTabId(): Promise<number | null> {
  const fromUrl = new URLSearchParams(location.search).get('tabId');
  if (fromUrl && /^\d+$/.test(fromUrl)) return Number(fromUrl);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [assertMode, setAssertMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((r: Reply) => {
    setSession(r.session);
    setAssertMode(r.assertMode);
    setError(r.ok ? null : r.error ?? 'Something went wrong.');
  }, []);

  useEffect(() => {
    void call({ type: 'session.get' }).then(apply);
    const onMsg = (m: { type?: string; session?: Session | null; assertMode?: boolean }) => {
      if (m?.type === 'session.updated') {
        setSession(m.session ?? null);
        setAssertMode(!!m.assertMode);
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, [apply]);

  const run = useCallback(
    async (msg: PanelMessage) => {
      setBusy(true);
      try {
        apply(await call(msg));
      } finally {
        setBusy(false);
      }
    },
    [apply],
  );

  const start = useCallback(async () => {
    const tabId = await currentTabId();
    if (tabId === null) {
      setError('No active tab found.');
      return;
    }
    await run({ type: 'session.start', tabId });
  }, [run]);

  return {
    session,
    assertMode,
    error,
    busy,
    start,
    stop: () => run({ type: 'session.stop' }),
    setAssert: (on: boolean) => run({ type: 'assert.set', on }),
    rename: (name: string) => run({ type: 'session.rename', name }),
    setMappings: (mappings: Mapping[]) => run({ type: 'mappings.set', mappings }),
    updateMapping: (stepId: string, patch: Partial<Omit<Mapping, 'stepId'>>) => run({ type: 'mapping.update', stepId, patch }),
    setParity: (pair: ParityPair) => run({ type: 'parity.set', pair }),
    removeParity: (assertStepId: string) => run({ type: 'parity.remove', assertStepId }),
    saveTestRun: (selected: string[], result: RunResponse) => run({ type: 'run.save', selected, run: result }),
    saveAgentRun: (agent: AgentResponse) => run({ type: 'agent.save', agent }),
  };
}
