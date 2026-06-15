import type { NextFunction, Request, Response } from 'express';
import { tooManyRequests } from './errors.js';

type Bucket = {
  count: number;
  resetAt: number;
};

type RateLimitOptions = {
  name: string;
  max: number;
  windowMs: number;
};

const buckets = new Map<string, Bucket>();

function clientKey(req: Request): string {
  const context = req.res?.locals.requestContext;
  if (context?.userId) return `user:${context.userId}`;
  if (context?.organizationId) return `org:${context.organizationId}`;
  return `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
}

export function createRateLimitMiddleware(options: RateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (options.max <= 0) return next();

    const now = Date.now();
    const key = `${options.name}:${clientKey(req)}`;
    const current = buckets.get(key);
    const bucket = current && current.resetAt > now
      ? current
      : { count: 0, resetAt: now + options.windowMs };

    bucket.count += 1;
    buckets.set(key, bucket);

    const remaining = Math.max(0, options.max - bucket.count);
    const resetSeconds = Math.ceil((bucket.resetAt - now) / 1000);
    res.setHeader('x-ratelimit-limit', String(options.max));
    res.setHeader('x-ratelimit-remaining', String(remaining));
    res.setHeader('x-ratelimit-reset', String(resetSeconds));

    if (bucket.count > options.max) {
      res.setHeader('retry-after', String(resetSeconds));
      return next(tooManyRequests('Rate limit exceeded. Please slow down and retry shortly.', {
        limit: options.max,
        windowMs: options.windowMs,
        resetSeconds
      }));
    }

    return next();
  };
}

export function clearRateLimitBucketsForTests() {
  buckets.clear();
}
