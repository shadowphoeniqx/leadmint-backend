import { Router } from 'express';
import { env } from '../config/env.js';
import { persistenceConfigured } from '../db/supabase.js';
import { buildOpenApiDocument } from '../services/openapi.service.js';
import { sendData } from '../utils/api.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  sendData(res, { ok: true, service: 'leadmint-backend', timestamp: new Date().toISOString() });
});

healthRouter.get('/ready', (_req, res) => {
  const checks = {
    supabase: persistenceConfigured(),
    searchProvider: env.SEARCH_PROVIDER === 'tavily' && Boolean(env.TAVILY_API_KEY),
    openai: Boolean(env.OPENAI_API_KEY),
    crawlerUserAgent: !env.CRAWLER_USER_AGENT.includes('hello@example.com')
      && !env.CRAWLER_USER_AGENT.includes('replace-with-your-email')
  };

  const requiredReady = checks.supabase && checks.searchProvider;
  return sendData(res, {
    ok: requiredReady,
    checks,
    service: 'leadmint-backend',
    timestamp: new Date().toISOString()
  }, undefined, requiredReady ? 200 : 503);
});

healthRouter.get('/openapi.json', (_req, res) => {
  res.json(buildOpenApiDocument());
});
