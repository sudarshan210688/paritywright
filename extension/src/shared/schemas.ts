import { z } from 'zod';

/* ------------------------------ Settings ------------------------------ */

/** Backend URL must point at the local backend (the only host the extension may call). */
export const BackendUrl = z
  .string()
  .trim()
  .regex(/^http:\/\/127\.0\.0\.1:\d{2,5}$/, 'Use http://127.0.0.1:<port> (no trailing slash).');

export const FallbackProvider = z.enum(['openai', 'anthropic']);
export type FallbackProvider = z.infer<typeof FallbackProvider>;

/** Gemma limits. Context = prompt + answer; changing it reloads the model. */
export const GEMMA_LIMITS = {
  context: { min: 2048, max: 32768, default: 8192 },
  output: { min: 256, max: 16384, default: 4096 },
  temperature: { min: 0, max: 2 },
} as const;

export const Settings = z
  .object({
    backendUrl: BackendUrl,
    token: z.string().trim().min(12, 'Token must be at least 12 characters (copy it from backend/.env).'),
    fallbackProvider: FallbackProvider,
    gemmaContextTokens: z
      .number({ message: 'Enter a number.' })
      .int('Whole number.')
      .min(GEMMA_LIMITS.context.min, `At least ${GEMMA_LIMITS.context.min}.`)
      .max(GEMMA_LIMITS.context.max, `At most ${GEMMA_LIMITS.context.max}.`),
    gemmaMaxOutputTokens: z
      .number({ message: 'Enter a number.' })
      .int('Whole number.')
      .min(GEMMA_LIMITS.output.min, `At least ${GEMMA_LIMITS.output.min}.`)
      .max(GEMMA_LIMITS.output.max, `At most ${GEMMA_LIMITS.output.max}.`),
    /** null = the model's own sampling; 0 = always the most likely token (greedy). */
    gemmaTemperature: z
      .number({ message: 'Enter a number or leave empty.' })
      .min(GEMMA_LIMITS.temperature.min, 'At least 0.')
      .max(GEMMA_LIMITS.temperature.max, 'At most 2.')
      .nullable(),
  })
  .refine((s) => s.gemmaMaxOutputTokens < s.gemmaContextTokens, {
    path: ['gemmaMaxOutputTokens'],
    message: 'Must be smaller than the context window (the prompt needs room too).',
  });
export type Settings = z.infer<typeof Settings>;

export const DEFAULT_SETTINGS: Settings = {
  backendUrl: 'http://127.0.0.1:4317',
  token: '',
  fallbackProvider: 'openai',
  gemmaContextTokens: GEMMA_LIMITS.context.default,
  gemmaMaxOutputTokens: GEMMA_LIMITS.output.default,
  gemmaTemperature: null,
} as Settings;

/** GET /health response. */
export const HealthResponse = z.object({
  ok: z.literal(true),
  version: z.string(),
  playwright: z.string().nullable(),
  claudeCli: z.string().nullable(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/* ------------------------------ Session model ------------------------------ */

const MAX_TEXT = 2_000;

export const LocatorSchema = z.object({
  strategy: z.enum(['role', 'label', 'placeholder', 'text', 'testid', 'css']),
  value: z.string().min(1).max(MAX_TEXT),
  alternates: z.array(z.string().max(MAX_TEXT)).max(2),
});

export const StepAction = z.enum(['click', 'fill', 'selectOption', 'check', 'uncheck', 'press', 'submit', 'navigate', 'assert']);

/** A step as the content script reports it (the service worker adds id, seq, frameId). */
export const RecordedStep = z.object({
  action: StepAction.exclude(['navigate']),
  locator: LocatorSchema,
  value: z.string().max(MAX_TEXT).optional(),
  url: z.string().max(MAX_TEXT),
  ts: z.number(),
});
export type RecordedStep = z.infer<typeof RecordedStep>;

export const ToolAnnotationsSchema = z.object({
  readOnly: z.boolean().optional(),
  untrustedContent: z.boolean().optional(),
  consequential: z.boolean().optional(),
});

export const HookToolSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(10_000),
  inputSchema: z.unknown().optional(),
  annotations: ToolAnnotationsSchema.optional(),
});

/** Events the hook sends over the private channel. */
export const HookEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tool.registered'), tool: HookToolSchema, source: z.enum(['hook', 'listed']) }),
  z.object({ type: z.literal('tool.unregistered'), name: z.string().min(1).max(200) }),
  z.object({
    type: z.literal('tool.called'),
    tool: z.string().min(1).max(200),
    input: z.unknown(),
    output: z.unknown(),
    isError: z.boolean(),
    ts: z.number(),
  }),
]);

/** A frame's answer to tools.sample. */
export const SampleReply = z.object({
  samples: z.array(z.object({ tool: z.string().min(1).max(200), output: z.unknown(), isError: z.boolean() })).max(50),
});

/* ------------------------------ Runtime messages ------------------------------ */

/** Content script → service worker. */
export const ContentMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('cs.hello'), url: z.string() }),
  z.object({ type: z.literal('step.recorded'), step: RecordedStep }),
  z.object({ type: z.literal('hook.event'), event: HookEventSchema, url: z.string() }),
]);
export type ContentMessage = z.infer<typeof ContentMessage>;

/** Side panel → service worker. */
export const PanelMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('session.start'), tabId: z.number().int(), name: z.string().trim().min(1).max(120).optional() }),
  z.object({ type: z.literal('session.stop') }),
  z.object({ type: z.literal('session.get') }),
  z.object({ type: z.literal('session.rename'), name: z.string().trim().min(1).max(120) }),
  z.object({ type: z.literal('assert.set'), on: z.boolean() }),
  z.object({ type: z.literal('mappings.set'), mappings: z.array(z.lazy(() => MappingSchema)).max(2_000) }),
  z.object({
    type: z.literal('parity.set'),
    pair: z.object({ assertStepId: z.string().min(1), readTool: z.string().min(1).max(200), resultPath: z.string().trim().min(1).max(300) }),
  }),
  z.object({ type: z.literal('parity.remove'), assertStepId: z.string().min(1) }),
  z.object({ type: z.literal('run.save'), selected: z.array(z.string().max(130)).max(30), run: z.lazy(() => RunResponse) }),
  z.object({ type: z.literal('agent.save'), agent: z.lazy(() => AgentResponse) }),
  z.object({
    type: z.literal('mapping.update'),
    stepId: z.string().min(1),
    patch: z.lazy(() => MappingSchema.omit({ stepId: true }).partial()),
  }),
]);
export type PanelMessage = z.infer<typeof PanelMessage>;

/** Service worker → content script. */
export const TabMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('recording.state'), recording: z.boolean(), assertMode: z.boolean() }),
  z.object({ type: z.literal('frame.locate'), url: z.string() }),
  z.object({ type: z.literal('tools.sample'), tools: z.array(z.string().min(1).max(200)).max(50) }),
]);
export type TabMessage = z.infer<typeof TabMessage>;

/* ------------------------------ Mapping (§5.5 output) ------------------------------ */

/** One mapping as a model returns it. */
export const ModelMapping = z.object({
  stepId: z.string().min(1),
  tool: z.string().min(1).nullable(),
  input: z.record(z.string(), z.unknown()).nullable(),
  confidence: z.number().min(0).max(1),
  reason: z.string().max(400),
  foldedInto: z.string().min(1).optional(),
  missing: z.array(z.string()).optional(),
});
export type ModelMapping = z.infer<typeof ModelMapping>;

export const ModelOutput = z.object({ mappings: z.array(ModelMapping) });

export const MappingSchema = ModelMapping.extend({
  input: z.unknown(),
  model: z.enum(['gemma', 'openai', 'anthropic', 'edited']),
  confirmed: z.boolean(),
});

/** POST /llm response from the local backend. */
export const LlmResponse = z.object({ mappings: z.array(z.unknown()), model: z.string(), provider: z.enum(['openai', 'anthropic']) });

/** POST /validate response. */
export const ValidateResponse = z.object({
  valid: z.boolean(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })),
});
export type ValidateResponse = z.infer<typeof ValidateResponse>;

/* ------------------------------ Runs ------------------------------ */

const RunTest = z.object({ title: z.string(), status: z.enum(['passed', 'failed', 'skipped']), durationMs: z.number(), error: z.string().optional() });

/** POST /run response. */
export const RunResponse = z.object({
  ok: z.boolean(),
  exitCode: z.number().nullable(),
  timedOut: z.boolean(),
  durationMs: z.number(),
  folder: z.string(),
  results: z.array(
    z.object({
      output: z.enum(['ui', 'webmcp', 'parity', 'contract']),
      file: z.string(),
      status: z.enum(['passed', 'failed', 'skipped']),
      durationMs: z.number(),
      tests: z.array(RunTest),
      error: z.string().optional(),
    }),
  ),
  log: z.string().optional(),
});
export type RunResponse = z.infer<typeof RunResponse>;

/** POST /agent-run response. */
export const AgentResponse = z.object({
  status: z.enum(['pass', 'fail']),
  steps: z.array(z.object({ order: z.number().optional(), tool: z.string(), ok: z.boolean(), note: z.string().optional() })),
  finalState: z.unknown().optional(),
  durationMs: z.number(),
  costUsd: z.number().optional(),
  folder: z.string(),
});
export type AgentResponse = z.infer<typeof AgentResponse>;
