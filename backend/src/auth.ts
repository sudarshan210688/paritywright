import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import type { Config } from './config.js';

/**
 * Blocks DNS-rebinding: the Host header must be the loopback address the backend listens on.
 */
export function hostGuard(port: number) {
  const allowed = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  return (req: Request, res: Response, next: NextFunction) => {
    if (!allowed.has(req.headers.host ?? '')) {
      res.status(403).json({ error: 'forbidden_host' });
      return;
    }
    next();
  };
}

/** Only the ParityWright extension may call from a browser. Requests without Origin (curl, tests) pass on to the token check. */
export function originGuard(extensionId: string) {
  const allowed = `chrome-extension://${extensionId}`;
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== allowed) {
      res.status(403).json({ error: 'forbidden_origin' });
      return;
    }
    next();
  };
}

export function corsForExtension(extensionId: string) {
  return cors({
    origin: `chrome-extension://${extensionId}`,
    allowedHeaders: ['content-type', 'x-token'],
    methods: ['GET', 'POST'],
    maxAge: 600,
  });
}

function sameSecret(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Every request needs x-token equal to TOKEN (CORS preflight is answered before this runs). */
export function tokenGuard(config: Pick<Config, 'TOKEN'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = req.header('x-token');
    if (!token || !sameSecret(token, config.TOKEN)) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    next();
  };
}
