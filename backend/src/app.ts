import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { randomUUID } from 'crypto';
import { env } from './config/env';
import apiRouter from './routes';
import { createRateLimiter } from './middleware/rateLimit.middleware';
import { notFoundHandler } from './middleware/notFound.middleware';
import { errorHandler } from './middleware/error.middleware';

export function createApp(): Express {
  const app = express();

  // Only trust reverse-proxy X-Forwarded-* headers when explicitly configured or running on Vercel
  app.set('trust proxy', env.TRUST_PROXY || Boolean(process.env.VERCEL) ? 1 : false);
  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    req.requestId = randomUUID();
    req.startedAt = performance.now();
    res.setHeader('X-Request-ID', req.requestId);
    res.on('finish', () => {
      if (env.NODE_ENV === 'test') return;
      console.info(
        JSON.stringify({
          type: 'http.request',
          timestamp: new Date().toISOString(),
          requestId: req.requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Number(
            (performance.now() - (req.startedAt ?? performance.now())).toFixed(2),
          ),
        }),
      );
    });
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          frameSrc: [
            "'self'",
            'https://www.youtube.com',
            'https://www.youtube-nocookie.com',
          ],
          scriptSrc: ["'self'", 'https://www.youtube.com', 'https://s.ytimg.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", env.CLIENT_URL, ...(env.SUPABASE_URL ? [env.SUPABASE_URL] : [])],
        },
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts:
        env.NODE_ENV === 'production'
          ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
          : false,
    }),
  );

  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    }),
  );

  app.use(express.json({ limit: '100kb' }));

  const globalApiLimiter = createRateLimiter({
    keyPrefix: 'api',
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX_REQUESTS,
    message: 'Too many API requests. Please slow down and try again.',
  });

  const authLimiter = createRateLimiter({
    keyPrefix: 'auth',
    windowMs: 60_000,
    max: 30,
    message: 'Too many authentication requests. Please wait a moment.',
  });

  const youtubeLimiter = createRateLimiter({
    keyPrefix: 'youtube',
    windowMs: 60_000,
    max: 30,
    message: 'Too many YouTube searches. Please wait a moment.',
  });

  app.use('/api', globalApiLimiter);
  app.use('/api/auth', authLimiter);
  app.use('/api/youtube', youtubeLimiter);
  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
