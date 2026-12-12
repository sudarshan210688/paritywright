import { Router } from 'express';

export interface HealthDeps {
  version: string;
  playwright: () => Promise<string | null>;
  claudeCli: () => Promise<string | null>;
}

export function healthRouter(deps: HealthDeps): Router {
  const r = Router();
  r.get('/health', async (_req, res) => {
    const [playwright, claudeCli] = await Promise.all([deps.playwright(), deps.claudeCli()]);
    res.json({ ok: true, version: deps.version, playwright, claudeCli });
  });
  return r;
}
