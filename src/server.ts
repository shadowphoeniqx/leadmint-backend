import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pino from 'pino';
import { ZodError } from 'zod';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pinoHttp = require('pino-http');
import { env } from './config/env.js';
import { healthRouter } from './routes/health.routes.js';
import { campaignRouter } from './routes/campaign.routes.js';
import { workspaceRouter } from './routes/workspace.routes.js';
import { requestIdMiddleware } from './utils/api.js';
import { requestContextMiddleware } from './utils/context.js';
import { AppError } from './utils/errors.js';
import { createRateLimitMiddleware } from './utils/rate-limit.js';

const logger = pino({ level: env.NODE_ENV === 'production' ? 'info' : 'debug' });
const app = express();

app.set('trust proxy', env.API_TRUST_PROXY);
app.use(helmet());
app.use(cors({ origin: env.APP_ORIGIN === '*' ? true : env.APP_ORIGIN }));
app.use(express.json({ limit: '1mb' }));
app.use(requestIdMiddleware);
app.use(requestContextMiddleware);
app.use('/api/campaigns/:id/pipeline-runs', createRateLimitMiddleware({
  name: 'pipeline',
  max: env.PIPELINE_RATE_LIMIT_MAX,
  windowMs: env.API_RATE_LIMIT_WINDOW_MS
}));
app.use('/api', createRateLimitMiddleware({
  name: 'api',
  max: env.API_RATE_LIMIT_MAX,
  windowMs: env.API_RATE_LIMIT_WINDOW_MS
}));
app.use(pinoHttp({ logger }));

app.use('/api', healthRouter);
app.use('/api', workspaceRouter);
app.use('/api', campaignRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: err.flatten(),
        requestId: res.locals.requestId
      }
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId: res.locals.requestId
      }
    });
  }

  const message = err instanceof Error ? err.message : 'Unknown error';
  logger.error({ err, requestId: res.locals.requestId }, message);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: env.NODE_ENV === 'production' ? 'Internal server error.' : message,
      requestId: res.locals.requestId
    }
  });
});

app.listen(env.PORT, () => {
  logger.info(`LeadMint backend running on port ${env.PORT}`);
});
