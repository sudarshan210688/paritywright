import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';
import { Router } from 'express';
import { z } from 'zod';

const ValidateRequest = z.object({
  schema: z.record(z.string(), z.unknown()),
  input: z.unknown(),
});

/** Draft-07-ish validator; unknown keywords from page schemas are tolerated, all errors reported. */
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });
const cache = new Map<string, ValidateFunction>();
const MAX_CACHE = 200;

function compile(schema: object): ValidateFunction {
  const key = JSON.stringify(schema);
  let fn = cache.get(key);
  if (!fn) {
    fn = ajv.compile(schema);
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(key, fn);
  }
  return fn;
}

const toError = (e: ErrorObject) => ({
  path: e.instancePath || '/',
  message: `${e.message ?? 'invalid'}${e.keyword === 'additionalProperties' ? `: ${String((e.params as { additionalProperty?: unknown }).additionalProperty)}` : ''}`,
});

/** POST /validate — checks a tool input against the tool's inputSchema (Ajv). */
export function validateRouter(): Router {
  const r = Router();
  r.post('/validate', (req, res) => {
    const parsed = ValidateRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Body must be { schema: object, input: any }' });
      return;
    }
    let fn: ValidateFunction;
    try {
      fn = compile(parsed.data.schema);
    } catch (e) {
      res.status(400).json({ error: `The tool's inputSchema is not a valid JSON Schema: ${(e as Error).message}` });
      return;
    }
    const valid = fn(parsed.data.input) as boolean;
    res.json({ valid, errors: valid ? [] : (fn.errors ?? []).map(toError) });
  });
  return r;
}
