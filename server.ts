
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

for (const envFile of ['.env.local', '.env']) {
  if (fs.existsSync(envFile)) {
    try {
      process.loadEnvFile?.(envFile);
    } catch {
      // Ignore if env file cannot be parsed
    }
  }
}

import { publicRouter } from './server/routes/public.js';
import { authRouter } from './server/routes/auth.js';
import { bookingsRouter } from './server/routes/bookings.js';
import { customerRouter } from './server/routes/customer.js';
import { ownerRouter } from './server/routes/owner.js';
import { adminRouter } from './server/routes/admin.js';

import { probeSupabaseSchema } from './server/lib/supabaseSync.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // Capture exact raw body for webhook signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Mount SERENAIRE API routes
  app.use('/api', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/payments', bookingsRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/owner', ownerRouter);
  app.use('/api/admin', adminRouter);

  // API 404 handler
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[SERENAIRE API Error]', err.message);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

// Export the Express application for Vercel
export const app = createApp();

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');

    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');

    app.use(express.static(distDir));

    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');

      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  // Run the schema probe only when starting the traditional server
  void probeSupabaseSchema();

  app.listen(port, '0.0.0.0', () => {
    console.log(`SERENAIRE server running on http://0.0.0.0:${port}`);
  });
}

// Start the local/traditional server, but let Vercel manage its own requests
if (process.env.VITEST !== 'true' && !process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start SERENAIRE server:', err);
    process.exit(1);
  });
}
