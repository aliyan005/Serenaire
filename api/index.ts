import type { VercelRequest, VercelResponse } from '@vercel/node';
import { app } from '../server.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const rawUrl = req.url ?? '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  const vpath = parsed.searchParams.get('__vpath');
  if (vpath !== null) {
    parsed.searchParams.delete('__vpath');
    const qs = parsed.searchParams.toString();
    const targetPath = parsed.pathname.startsWith('/api/index')
      ? `/api/${vpath.replace(/^\/+/, '')}`
      : parsed.pathname;
    req.url = qs ? `${targetPath}?${qs}` : targetPath;
  }
  return app(req, res);
}
