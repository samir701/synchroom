import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyPrefix?: string;
}

const MAX_BUCKET_ENTRIES = 10_000;

/**
 * Lightweight zero-dependency in-memory sliding-window rate limiter.
 * Returns HTTP 429 with `Retry-After` and `X-RateLimit-*` headers when exceeded.
 * Note: single-process store; use a shared store (e.g. Redis) for multi-instance deployments.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const store = new Map<string, RateLimitEntry>();
  const prefix = options.keyPrefix ?? 'global';
  const message =
    options.message ?? 'Too many requests. Please wait a moment and try again.';

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }, options.windowMs);
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (env.NODE_ENV === 'test' && req.headers['x-enforce-rate-limit'] !== 'true') {
      next();
      return;
    }

    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${prefix}:${clientIp}`;

    // Guard against unbounded memory growth under spoofed IP floods
    if (!store.has(key) && store.size >= MAX_BUCKET_ENTRIES) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }

    const existing = store.get(key);
    let entry: RateLimitEntry;
    if (!existing || existing.resetAt <= now) {
      entry = { count: 1, resetAt: now + options.windowMs };
      store.set(key, entry);
    } else {
      existing.count += 1;
      entry = existing;
    }

    const remaining = Math.max(0, options.max - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        success: false,
        statusCode: 429,
        message,
      });
      return;
    }

    next();
  };
}
