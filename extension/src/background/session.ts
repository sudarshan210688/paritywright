import type { HookEventSchema, RecordedStep } from '../shared/schemas';
import type { FrameInfo, Mapping, NavCause, ParityPair, SavedAgentRun, SavedTestRun, Session, Step, ToolDef, ToolSample } from '../shared/types';
import { kvGet, kvSet } from './db';
import type { z } from 'zod';

type HookEvent = z.infer<typeof HookEventSchema>;

const KEY = 'session:current';
const uid = () => crypto.randomUUID();

export function navCause(transitionType: string, qualifiers: string[] = []): NavCause {
  if (qualifiers.includes('forward_back')) return 'history';
  switch (transitionType) {
    case 'link':
      return 'link';
    case 'typed':
    case 'auto_bookmark':
    case 'generated':
    case 'keyword':
    case 'keyword_generated':
      return 'typed';
    case 'form_submit':
      return 'form';
    case 'reload':
      return 'reload';
    default:
      return 'other';
  }
}

/** Holds the one current session, persists it to IndexedDB and tells the side panel and tab about changes. */
export class SessionStore {
  current: Session | null = null;
  assertMode = false;
  private awaitingStart = false;
  readonly ready: Promise<void>;

  constructor() {
    this.ready = kvGet<Session>(KEY).then((s) => {
      this.current = s ?? null;
    });
  }

  get recordingTabId(): number | null {
    return this.current?.status === 'recording' ? this.current.tabId : null;
  }

  state(): { recording: boolean; assertMode: boolean } {
    return { recording: this.current?.status === 'recording', assertMode: this.assertMode };
  }

  private async changed(): Promise<void> {
    await kvSet(KEY, this.current);
    chrome.runtime.sendMessage({ type: 'session.updated', session: this.current, assertMode: this.assertMode }).catch(() => undefined);
  }

  private tellTab(): void {
    const tabId = this.current?.tabId;
    if (tabId === undefined) return;
    // Every frame: steps and asserts can happen inside iframes.
    chrome.tabs.sendMessage(tabId, { type: 'recording.state', ...this.state() }).catch(() => undefined);
  }

  async start(tabId: number, name?: string): Promise<Session> {
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url ?? '';
    if (!/^https?:\/\//.test(url)) throw new Error('Open an http(s) page in this tab first.');
    const host = new URL(url).host;
    this.current = {
      id: uid(),
      name: name ?? (tab.title?.trim() || host),
      startUrl: url,
      tabId,
      startedAt: Date.now(),
      status: 'recording',
      steps: [],
      tools: [],
      toolCalls: [],
      mappings: [],
      parityPairs: [],
      frames: [],
      samples: [],
    };
    this.assertMode = false;
    this.awaitingStart = true;
    await this.changed();
    // Reload so the hook sees every tool registration from the first script on.
    await chrome.tabs.reload(tabId);
    return this.current;
  }

  async stop(): Promise<Session | null> {
    if (this.current?.status === 'recording') {
      this.current.status = 'stopped';
      this.current.stoppedAt = Date.now();
      this.assertMode = false;
      this.awaitingStart = false;
      this.tellTab();
      await this.changed();
    }
    return this.current;
  }

  /** Stores the read-only tool results taken right after Stop, for the session that was just stopped. */
  async setSamples(sessionId: string, samples: ToolSample[]): Promise<void> {
    if (!this.current || this.current.id !== sessionId || this.current.status !== 'stopped') return;
    this.current.samples = samples;
    await this.changed();
  }

  /** Keeps the last test run or agent run with the recording, so results and the report survive closing the panel. */
  async saveRun(saved: { tests?: SavedTestRun; agent?: SavedAgentRun }): Promise<void> {
    if (!this.current) throw new Error('No session.');
    if (saved.tests) this.current.lastTestRun = saved.tests;
    if (saved.agent) this.current.lastAgentRun = saved.agent;
    await this.changed();
  }

  async rename(name: string): Promise<void> {
    if (!this.current) return;
    this.current.name = name;
    await this.changed();
  }

  async setAssert(on: boolean): Promise<void> {
    if (this.current?.status !== 'recording') return;
    this.assertMode = on;
    this.tellTab();
    await this.changed();
  }

  private push(step: Omit<Step, 'id' | 'seq'>): void {
    const s = this.current!;
    s.steps.push({ ...step, id: uid(), seq: s.steps.length + 1 });
  }

  async addStep(step: RecordedStep, frameId: number): Promise<void> {
    if (this.current?.status !== 'recording') return;
    this.push({ ...step, frameId });
    if (step.action === 'assert') this.assertMode = false; // one assert per toggle
    if (step.action === 'assert') this.tellTab();
    await this.changed();
  }

  async addNavigate(url: string, cause: NavCause): Promise<void> {
    const s = this.current;
    if (s?.status !== 'recording') return;
    const effective: NavCause = this.awaitingStart ? 'start' : cause;
    this.awaitingStart = false;
    const last = s.steps[s.steps.length - 1];
    if (last?.action === 'navigate' && last.url === url && Date.now() - last.ts < 1500) return;
    if (effective === 'start') {
      // A fresh start: the reload resets the page's tools and frames.
      s.tools = [];
      s.frames = [];
    }
    this.push({ action: 'navigate', url, ts: Date.now(), frameId: 0, navCause: effective });
    await this.changed();
  }

  hasFrame(frameId: number): boolean {
    return frameId === 0 || !!this.current?.frames?.some((f) => f.frameId === frameId);
  }

  /** Remembers a child frame (no save: the step or event that follows saves). */
  addFrame(info: FrameInfo): void {
    const s = this.current;
    if (s?.status !== 'recording' || this.hasFrame(info.frameId)) return;
    s.frames = [...(s.frames ?? []), info];
  }

  async hookEvent(ev: HookEvent, url: string, frameId: number): Promise<void> {
    const s = this.current;
    if (s?.status !== 'recording') return;
    if (ev.type === 'tool.registered') {
      const def: ToolDef = { ...ev.tool, frameId, source: ev.source, url };
      const i = s.tools.findIndex((t) => t.name === def.name && t.frameId === frameId);
      if (i >= 0) {
        // A hook registration beats a listing of the same tool.
        if (!(s.tools[i]!.source === 'hook' && def.source === 'listed')) s.tools[i] = def;
      } else s.tools.push(def);
    } else if (ev.type === 'tool.unregistered') {
      s.tools = s.tools.filter((t) => !(t.name === ev.name && t.frameId === frameId));
    } else {
      const last = s.steps[s.steps.length - 1];
      s.toolCalls.push({
        id: uid(),
        tool: ev.tool,
        input: ev.input,
        output: ev.output,
        isError: ev.isError,
        ts: ev.ts,
        frameId,
        ...(last ? { afterStepId: last.id } : {}),
      });
    }
    await this.changed();
  }

  async setMappings(mappings: Mapping[]): Promise<void> {
    if (!this.current) throw new Error('No session.');
    if (this.current.status === 'recording') throw new Error('Stop the recording before mapping.');
    const ids = new Set(this.current.steps.map((s) => s.id));
    const asserts = new Set(this.current.steps.filter((s) => s.action === 'assert').map((s) => s.id));
    this.current.mappings = mappings.filter((m) => ids.has(m.stepId)).map((m) => (asserts.has(m.stepId) ? { ...m, tool: null, input: null } : m));
    await this.changed();
  }

  async updateMapping(stepId: string, patch: Partial<Omit<Mapping, 'stepId'>>): Promise<void> {
    const m = this.current?.mappings.find((x) => x.stepId === stepId);
    if (!m) throw new Error('No mapping for that step.');
    Object.assign(m, patch);
    // An assert checks the page; it never calls a tool. Its read-only tool belongs in the parity check.
    if (this.current?.steps.find((x) => x.id === stepId)?.action === 'assert') Object.assign(m, { tool: null, input: null });
    await this.changed();
  }

  async setParity(pair: ParityPair): Promise<void> {
    const s = this.current;
    if (!s) throw new Error('No session.');
    const step = s.steps.find((x) => x.id === pair.assertStepId);
    if (step?.action !== 'assert') throw new Error('Parity checks belong to assert steps.');
    if (!s.tools.some((t) => t.name === pair.readTool && t.frameId === step.frameId)) throw new Error(`Tool ${pair.readTool} is not registered in that frame.`);
    s.parityPairs = [...s.parityPairs.filter((p) => p.assertStepId !== pair.assertStepId), pair];
    await this.changed();
  }

  async removeParity(assertStepId: string): Promise<void> {
    if (!this.current) return;
    this.current.parityPairs = this.current.parityPairs.filter((p) => p.assertStepId !== assertStepId);
    await this.changed();
  }

  async tabClosed(tabId: number): Promise<void> {
    if (this.recordingTabId === tabId) await this.stop();
  }
}
