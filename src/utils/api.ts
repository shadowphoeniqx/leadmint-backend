import { randomUUID } from 'crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const existing = req.header('x-request-id');
  const requestId = existing && existing.trim().length ? existing.trim() : randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}

export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function sendData<T>(res: Response, data: T, meta?: Record<string, unknown>, statusCode = 200) {
  const body: { data: T; meta?: Record<string, unknown> } = { data };
  if (meta) body.meta = { ...meta, requestId: res.locals.requestId };
  else body.meta = { requestId: res.locals.requestId };
  return res.status(statusCode).json(body);
}
