import type { NextFunction, Request, Response } from 'express';
import { supabase } from '../db/supabase.js';

export type RequestContext = {
  organizationId?: string;
  userId?: string;
  authMethod: 'none' | 'headers' | 'supabase_jwt';
};

declare module 'express-serve-static-core' {
  interface Locals {
    requestContext?: RequestContext;
  }
}

function bearerToken(req: Request): string | undefined {
  const authorization = req.header('authorization');
  if (!authorization?.toLowerCase().startsWith('bearer ')) return undefined;
  return authorization.slice('bearer '.length).trim();
}

export async function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const organizationId = req.header('x-organization-id')?.trim() || undefined;
  const headerUserId = req.header('x-user-id')?.trim() || undefined;
  const token = bearerToken(req);

  if (token && supabase) {
    try {
      const { data } = await supabase.auth.getUser(token);
      if (data.user) {
        res.locals.requestContext = {
          organizationId,
          userId: data.user.id,
          authMethod: 'supabase_jwt'
        };
        return next();
      }
    } catch {
      // Fall through to header/no-auth context for local development and webhook-style callers.
    }
  }

  res.locals.requestContext = {
    organizationId,
    userId: headerUserId,
    authMethod: organizationId || headerUserId ? 'headers' : 'none'
  };
  return next();
}
