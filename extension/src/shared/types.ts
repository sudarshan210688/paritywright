import type { AgentResponse, RunResponse } from './schemas';
/** Session data model. */

export type StepAction = 'click' | 'fill' | 'selectOption' | 'check' | 'uncheck' | 'press' | 'submit' | 'navigate' | 'assert';

/** Why a navigate step happened; the exporter turns `start` into page.goto and the rest into URL waits. */
export type NavCause = 'start' | 'link' | 'typed' | 'form' | 'reload' | 'history' | 'other';

export interface Locator {
  strategy: 'role' | 'label' | 'placeholder' | 'text' | 'testid' | 'css';
  /** Playwright code, e.g. getByRole('button', { name: 'Add to bag' }) */
  value: string;
  alternates: string[];
}

export interface Step {
  id: string;
  seq: number;
  frameId: number;
  action: StepAction;
  /** Absent for navigate steps. */
  locator?: Locator;
  /** Filled text (masked as {{SECRET}}), selected option, key, or asserted text. */
  value?: string;
  url: string;
  ts: number;
  navCause?: NavCause;
}

export interface ToolAnnotations {
  readOnly?: boolean;
  untrustedContent?: boolean;
  consequential?: boolean;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema?: unknown;
  annotations?: ToolAnnotations;
  frameId: number;
  /** hook = registered after ParityWright's hook loaded (calls are logged); listed = found via getTools() only (calls not captured). */
  source: 'hook' | 'listed';
  url: string;
}

export interface ToolCall {
  id: string;
  tool: string;
  input: unknown;
  output: unknown;
  isError: boolean;
  ts: number;
  frameId: number;
  afterStepId?: string;
}

/** The last Playwright run from the Tests tab, kept with the recording. */
export interface SavedTestRun {
  at: number;
  /** Spec files that were run. */
  selected: string[];
  run: RunResponse;
}

/** The last agent run from the Agent tab, kept with the recording. */
export interface SavedAgentRun {
  at: number;
  agent: AgentResponse;
}

/** A read-only tool run once with {} right after the recording stopped. Not a journey action. */
export interface ToolSample {
  tool: string;
  frameId: number;
  output: unknown;
  isError: boolean;
  ts: number;
}

export type MappingModel = 'gemma' | 'openai' | 'anthropic';

/** One suggested (and possibly edited/confirmed) step → tool mapping. §5.5 output plus review state. */
export interface Mapping {
  stepId: string;
  tool: string | null;
  input: unknown;
  confidence: number;
  reason: string;
  foldedInto?: string;
  missing?: string[];
  /** Which model suggested it; 'edited' after a manual change. */
  model: MappingModel | 'edited';
  confirmed: boolean;
}

/** Parity check on an assert step: after it, call a read-only tool and compare the asserted element with one field of the result. */
export interface ParityPair {
  assertStepId: string;
  readTool: string;
  /** Dotted path into the tool result, e.g. structuredContent.item_count or content[0].text.item_count (JSON text is parsed on the way). */
  resultPath: string;
}

/** One step from a frame to a child iframe: a CSS selector for the iframe element, plus an index when it is not unique. */
export interface FrameHop {
  css: string;
  nth?: number;
}

/** A child frame seen while recording. `path` leads from the main frame to it; null hops are filled from the URL at export. */
export interface FrameInfo {
  frameId: number;
  parentFrameId: number;
  /** The frame's own URL when first seen. */
  url: string;
  /** The main page's URL when the frame was first seen. */
  pageUrl: string;
  /** How to find this frame's iframe element inside its parent frame; null when the parent could not tell. */
  hop: FrameHop | null;
}

export interface Session {
  id: string;
  name: string;
  startUrl: string;
  tabId: number;
  startedAt: number;
  stoppedAt?: number;
  status: 'recording' | 'stopped';
  steps: Step[];
  tools: ToolDef[];
  toolCalls: ToolCall[];
  mappings: Mapping[];
  parityPairs: ParityPair[];
  /** Child frames that produced steps, tools or calls (absent in sessions recorded before iframe support). */
  frames?: FrameInfo[];
  /** Read-only tools run once after Stop (absent in older sessions). Never part of the journey or the agent plan. */
  samples?: ToolSample[];
  lastTestRun?: SavedTestRun;
  lastAgentRun?: SavedAgentRun;
}
