import express, { type Router } from 'express';
import { fileURLToPath } from 'node:url';

/** backend/fixtures, from src/ (tsx) and from dist/ (build) alike. */
export const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));

/**
 * Dev only (SERVE_FIXTURES=1): serves the test pages in backend/fixtures under /fixtures/, without a token,
 * so a browser can open them. Static files only; dotfiles and directory listings are refused.
 */
export function fixturesRouter(): Router {
  const router = express.Router();
  router.use('/fixtures', express.static(FIXTURES_DIR, { dotfiles: 'deny', index: 'index.html', redirect: true }));
  router.use('/fixtures', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });
  return router;
}
