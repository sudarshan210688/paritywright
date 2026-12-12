import express, { type Express } from 'express';
import type { Config } from './config.js';
import { corsForExtension, hostGuard, originGuard, tokenGuard } from './auth.js';
import { healthRouter, type HealthDeps } from './routes/health.js';
import { llmRouter } from './routes/llm.js';
import { validateRouter } from './routes/validate.js';
import { runRouter } from './routes/run.js';
import { fixturesRouter } from './fixtures.js';
import type { runCommand } from './runner.js';
import type { FetchLike } from './providers/types.js';

/**
 * Builds the app without listening, so tests can drive it. Guard order matters: host → origin → CORS → token → routes.
 * Dev fixtures (SERVE_FIXTURES=1) sit after the host guard and before the token: a browser tab opens them directly.
 */
export function createApp(config: Config, health: HealthDeps, deps: { fetch?: FetchLike; run?: typeof runCommand } = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(hostGuard(config.PORT));
  if (config.SERVE_FIXTURES === '1') app.use(fixturesRouter());
  app.use(originGuard(config.EXTENSION_ID));
  app.use(corsForExtension(config.EXTENSION_ID));
  app.use(tokenGuard(config));
  app.use(express.json({ limit: '4mb' }));
  app.use(healthRouter(health));
  app.use(llmRouter(config, deps.fetch ?? fetch));
  app.use(validateRouter());
  app.use(runRouter(config, deps.run ? { run: deps.run } : {}));
  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });
  return app;
}
