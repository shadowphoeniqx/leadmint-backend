import { env } from '../config/env.js';
import { countRowsCreatedSince } from '../db/supabase.js';
import type { RequestContext } from '../utils/context.js';
import { usageLimitExceeded } from '../utils/errors.js';

export type UsageResource = 'campaigns' | 'pipeline_runs';

const TABLE_BY_RESOURCE: Record<UsageResource, string> = {
  campaigns: 'campaigns',
  pipeline_runs: 'pipeline_runs'
};

export function monthlyWindowStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)).toISOString();
}

export function monthlyLimitFor(resource: UsageResource): number {
  if (resource === 'campaigns') return env.ORG_MONTHLY_CAMPAIGN_LIMIT;
  return env.ORG_MONTHLY_PIPELINE_RUN_LIMIT;
}

export async function getUsageForOrganization(organizationId: string) {
  const since = monthlyWindowStart();
  const [campaigns, pipelineRuns] = await Promise.all([
    countRowsCreatedSince('campaigns', organizationId, since),
    countRowsCreatedSince('pipeline_runs', organizationId, since)
  ]);

  const error = campaigns.error || pipelineRuns.error;
  if (error) throw error;

  return {
    windowStart: since,
    usage: {
      campaigns: campaigns.count,
      pipelineRuns: pipelineRuns.count
    },
    limits: {
      campaigns: env.ORG_MONTHLY_CAMPAIGN_LIMIT,
      pipelineRuns: env.ORG_MONTHLY_PIPELINE_RUN_LIMIT
    }
  };
}

export async function assertMonthlyUsageAvailable(resource: UsageResource, context?: RequestContext) {
  if (!context?.organizationId) return;

  const limit = monthlyLimitFor(resource);
  if (limit <= 0) return;

  const since = monthlyWindowStart();
  const count = await countRowsCreatedSince(TABLE_BY_RESOURCE[resource], context.organizationId, since);
  if (count.error) throw count.error;
  if (count.count >= limit) {
    throw usageLimitExceeded('Monthly organization usage limit reached.', {
      resource,
      limit,
      used: count.count,
      windowStart: since
    });
  }
}
