import { randomUUID } from 'crypto';
import pino from 'pino';
import { env } from './config/env.js';
import { persistenceConfigured } from './db/supabase.js';
import { processNextQueuedPipelineRun } from './services/pipeline.service.js';
import { sleep } from './utils/http.js';

const logger = pino({ level: env.NODE_ENV === 'production' ? 'info' : 'debug' });
const workerId = `leadmint-worker-${randomUUID()}`;
let stopping = false;

process.on('SIGINT', () => {
  stopping = true;
});

process.on('SIGTERM', () => {
  stopping = true;
});

async function main() {
  if (!persistenceConfigured()) {
    throw new Error('Supabase persistence is required to run the pipeline worker.');
  }

  logger.info({
    workerId,
    pollMs: env.PIPELINE_WORKER_POLL_MS
  }, 'LeadMint pipeline worker started.');

  let lastIdleLogAt = 0;

  while (!stopping) {
    const run = await processNextQueuedPipelineRun(workerId);
    if (run) {
      logger.info({ workerId, runId: run.id, campaignId: run.campaignId }, 'Pipeline run processed.');
      continue;
    }

    const now = Date.now();
    if (now - lastIdleLogAt >= env.PIPELINE_WORKER_IDLE_LOG_MS) {
      logger.debug({ workerId }, 'No queued pipeline runs.');
      lastIdleLogAt = now;
    }

    await sleep(env.PIPELINE_WORKER_POLL_MS);
  }

  logger.info({ workerId }, 'LeadMint pipeline worker stopped.');
}

main().catch((error) => {
  logger.error({ err: error, workerId }, 'LeadMint pipeline worker crashed.');
  process.exitCode = 1;
});
