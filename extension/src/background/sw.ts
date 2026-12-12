/// <reference types="chrome" />
import { ContentMessage, PanelMessage, SampleReply } from '../shared/schemas';
import { navCause, SessionStore } from './session';
import type { FrameHop, Mapping, ToolSample } from '../shared/types';
import { removeStaleStores } from './legacy';
import { sampleTargets } from './samples';

const store = new SessionStore();

function openPanelOnClick(): void {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err: unknown) => {
    console.error('[paritywright] setPanelBehavior failed', err);
  });
}
chrome.runtime.onInstalled.addListener(openPanelOnClick);
chrome.runtime.onInstalled.addListener(() => {
  void removeStaleStores().then((removed) => {
    if (removed.length) console.info('[paritywright] removed old stores:', removed.join(', '));
  });
});
chrome.runtime.onStartup.addListener(openPanelOnClick);

const PANEL_URL = chrome.runtime.getURL('sidepanel.html');

/** Records a child frame (and its ancestors) the first time it reports: parent, page URL and the iframe that hosts it. */
async function ensureFrame(tabId: number, frameId: number, depth = 0): Promise<void> {
  if (store.hasFrame(frameId) || depth > 8) return;
  const frame = await chrome.webNavigation.getFrame({ tabId, frameId }).catch(() => null);
  if (!frame) return;
  const parentFrameId = frame.parentFrameId < 0 ? 0 : frame.parentFrameId;
  if (parentFrameId !== 0) await ensureFrame(tabId, parentFrameId, depth + 1);
  const main = await chrome.webNavigation.getFrame({ tabId, frameId: 0 }).catch(() => null);
  const reply = (await chrome.tabs
    .sendMessage(tabId, { type: 'frame.locate', url: frame.url }, { frameId: parentFrameId })
    .catch(() => null)) as { hop?: FrameHop | null } | null;
  store.addFrame({ frameId, parentFrameId, url: frame.url, pageUrl: main?.url ?? '', hop: reply?.hop ?? null });
}

async function handleContent(msg: unknown, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const parsed = ContentMessage.safeParse(msg);
  const tabId = sender.tab?.id;
  if (!parsed.success || tabId === undefined) return undefined;
  await store.ready;
  const m = parsed.data;
  if (m.type === 'cs.hello') return tabId === store.recordingTabId ? store.state() : { recording: false, assertMode: false };
  if (tabId !== store.recordingTabId) return undefined;
  const frameId = sender.frameId ?? 0;
  if (frameId !== 0) await ensureFrame(tabId, frameId);
  if (m.type === 'step.recorded') await store.addStep(m.step, frameId);
  else await store.hookEvent(m.event, m.url, frameId);
  return undefined;
}

/** Runs every read-only, no-input tool once in the frame that owns it, then stores the results on the session. */
async function sampleAfterStop(): Promise<void> {
  const s = store.current;
  if (!s || s.status !== 'stopped') return;
  const samples: ToolSample[] = [];
  for (const [frameId, tools] of sampleTargets(s.tools)) {
    const reply = await chrome.tabs.sendMessage(s.tabId, { type: 'tools.sample', tools }, { frameId }).catch(() => null);
    const parsed = SampleReply.safeParse(reply);
    if (!parsed.success) continue;
    for (const r of parsed.data.samples) samples.push({ tool: r.tool, frameId, output: r.output, isError: r.isError, ts: Date.now() });
  }
  await store.setSamples(s.id, samples);
}

// One content message at a time, so steps keep their order even when a child frame needs a lookup first.
let contentQueue: Promise<unknown> = Promise.resolve();
function queueContent(msg: unknown, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const isHello = (msg as { type?: unknown } | null)?.type === 'cs.hello';
  if (isHello) return handleContent(msg, sender);
  const run = contentQueue.then(() => handleContent(msg, sender));
  contentQueue = run.catch(() => undefined);
  return run;
}

async function handlePanel(msg: unknown): Promise<unknown> {
  const parsed = PanelMessage.safeParse(msg);
  if (!parsed.success) return { ok: false, error: 'Bad message' };
  await store.ready;
  const m = parsed.data;
  try {
    switch (m.type) {
      case 'session.start':
        await store.start(m.tabId, m.name);
        break;
      case 'session.stop':
        await store.stop();
        void sampleAfterStop();
        break;
      case 'session.rename':
        await store.rename(m.name);
        break;
      case 'assert.set':
        await store.setAssert(m.on);
        break;
      case 'mappings.set':
        await store.setMappings(m.mappings as Mapping[]);
        break;
      case 'mapping.update':
        await store.updateMapping(m.stepId, m.patch as Partial<Omit<Mapping, 'stepId'>>);
        break;
      case 'parity.set':
        await store.setParity(m.pair);
        break;
      case 'parity.remove':
        await store.removeParity(m.assertStepId);
        break;
      case 'run.save':
        await store.saveRun({ tests: { at: Date.now(), selected: m.selected, run: m.run } });
        break;
      case 'agent.save':
        await store.saveRun({ agent: { at: Date.now(), agent: m.agent } });
        break;
      case 'session.get':
        break;
    }
    return { ok: true, session: store.current, assertMode: store.assertMode };
  } catch (e) {
    return { ok: false, error: (e as Error).message, session: store.current, assertMode: store.assertMode };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  // The side panel is an extension page; content scripts report the web page's URL.
  const fromPanel = (sender.url ?? '').startsWith(PANEL_URL);
  const work = fromPanel ? handlePanel(msg) : sender.tab ? queueContent(msg, sender) : Promise.resolve(undefined);
  work.then(sendResponse, () => sendResponse(undefined));
  return true;
});

chrome.webNavigation.onCommitted.addListener((d) => {
  void store.ready.then(() => {
    if (d.frameId === 0 && d.tabId === store.recordingTabId) void store.addNavigate(d.url, navCause(d.transitionType, d.transitionQualifiers));
  });
});

chrome.webNavigation.onHistoryStateUpdated.addListener((d) => {
  void store.ready.then(() => {
    if (d.frameId === 0 && d.tabId === store.recordingTabId) void store.addNavigate(d.url, 'history');
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void store.ready.then(() => store.tabClosed(tabId));
});
