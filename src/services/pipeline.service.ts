import { randomUUID } from 'crypto';
import { env } from '../config/env.js';
import {
  claimQueuedPipelineRun,
  getCampaign,
  getPipelineRunRecord,
  getNextQueuedPipelineRun,
  insertRow,
  listCampaignPipelineRuns,
  listPipelineRunEvents,
  listSuppressionEntries,
  mapCompanyRow,
  persistenceConfigured,
  updateRow,
  upsertCompany
} from '../db/supabase.js';
import {
  CampaignInput,
  CampaignStrategy,
  CompanyCandidate,
  PipelineEvent,
  PipelineRun,
  PipelineRunStage
} from '../types/index.js';
import type { RequestContext } from '../utils/context.js';
import { isCompanySuppressed } from '../utils/suppression.js';
import { discoverCompanies } from './search.service.js';
import { enrichAndMaybePersist } from './lead-workflow.service.js';

const runs = new Map<string, PipelineRun>();
const events = new Map<string, PipelineEvent[]>();

function now() {
  return new Date().toISOString();
}

function persistableRun(run: PipelineRun, context?: RequestContext) {
  return {
    id: run.id,
    organization_id: context?.organizationId,
    created_by: context?.userId,
    campaign_id: run.campaignId,
    status: run.status,
    stage: run.stage,
    progress: run.progress,
    options: run.options,
    error: run.error,
    worker_id: run.workerId,
    claimed_at: run.claimedAt,
    attempts: run.attempts ?? 0,
    started_at: run.startedAt,
    completed_at: run.completedAt,
    created_at: run.createdAt,
    updated_at: run.updatedAt
  };
}

function setRun(run: PipelineRun, context?: RequestContext) {
  run.updatedAt = now();
  runs.set(run.id, run);
  if (persistenceConfigured()) {
    void updateRow('pipeline_runs', run.id, persistableRun(run, context));
  }
}

function addEvent(run: PipelineRun, event: Omit<PipelineEvent, 'id' | 'runId' | 'createdAt'>, context?: RequestContext) {
  const fullEvent: PipelineEvent = {
    id: randomUUID(),
    runId: run.id,
    createdAt: now(),
    ...event
  };
  const runEvents = events.get(run.id) ?? [];
  runEvents.push(fullEvent);
  events.set(run.id, runEvents);

  if (persistenceConfigured()) {
    void insertRow('pipeline_events', {
      id: fullEvent.id,
      organization_id: context?.organizationId,
      created_by: context?.userId,
      run_id: fullEvent.runId,
      type: fullEvent.type,
      stage: fullEvent.stage,
      message: fullEvent.message,
      payload: fullEvent.payload,
      created_at: fullEvent.createdAt
    });
  }
}

function updateStage(run: PipelineRun, stage: PipelineRunStage, context?: RequestContext) {
  run.stage = stage;
  setRun(run, context);
}

function companyFromSaved(saved: unknown, fallback: CompanyCandidate): { company: CompanyCandidate; id?: string } {
  if (!saved) return { company: fallback };
  return { company: mapCompanyRow(saved), id: (saved as any).id };
}

function contextFromRun(run: PipelineRun): RequestContext {
  return {
    organizationId: run.organizationId,
    userId: run.createdBy,
    authMethod: run.organizationId || run.createdBy ? 'headers' : 'none'
  };
}

export async function processPipelineRun(run: PipelineRun, params: {
  strategy?: CampaignStrategy;
  context?: RequestContext;
}) {
  try {
    run.status = 'running';
    run.startedAt = now();
    updateStage(run, 'loading_campaign', params.context);
    addEvent(run, { type: 'info', stage: 'loading_campaign', message: 'Loading campaign strategy and settings.' }, params.context);

    let campaignInput: CampaignInput = {
      whatYouSell: 'B2B service',
      targetRegion: 'Unknown',
      painPointSolved: 'Unknown',
      campaignGoal: 'Review qualified leads'
    };
    let strategy = params.strategy;

    if (!strategy) {
      const campaignResult = await getCampaign(run.campaignId, params.context);
      if (campaignResult.error) throw campaignResult.error;
      if (!campaignResult.data) throw new Error('Campaign strategy is required to run the pipeline.');
      campaignInput = (campaignResult.data as any).input as CampaignInput;
      strategy = (campaignResult.data as any).strategy as CampaignStrategy;
    }

    updateStage(run, 'discovering_companies', params.context);
    addEvent(run, { type: 'info', stage: 'discovering_companies', message: 'Discovering public company websites.' }, params.context);

    const discovered = await discoverCompanies(strategy, run.options.discoveryLimit);
    const suppressionResult = await listSuppressionEntries(params.context);
    if (suppressionResult.error) throw suppressionResult.error;
    const suppressions = suppressionResult.data ?? [];
    const suppressedCompanies = discovered.filter((company) => isCompanySuppressed(company, suppressions));
    const allowedCompanies = discovered.filter((company) => !isCompanySuppressed(company, suppressions));

    run.progress.companiesDiscovered = allowedCompanies.length;
    run.progress.completedSteps += 1;
    setRun(run, params.context);

    if (suppressedCompanies.length) {
      addEvent(run, {
        type: 'warning',
        stage: 'discovering_companies',
        message: `${suppressedCompanies.length} discovered candidate(s) skipped by suppression rules.`,
        payload: { count: suppressedCompanies.length, companies: suppressedCompanies.map((company) => company.companyName) }
      }, params.context);
    }

    addEvent(run, {
      type: allowedCompanies.length ? 'success' : 'warning',
      stage: 'discovering_companies',
      message: `Discovered ${allowedCompanies.length} candidate companies after suppression checks.`,
      payload: { count: allowedCompanies.length, rawCount: discovered.length }
    }, params.context);

    updateStage(run, 'saving_companies', params.context);
    const savedCompanies: Array<{ company: CompanyCandidate; id?: string }> = [];
    for (const company of allowedCompanies) {
      const saved = await upsertCompany(run.campaignId.startsWith('local-') ? null : run.campaignId, company, params.context);
      if (saved.error) throw saved.error;
      savedCompanies.push(companyFromSaved(saved.data, company));
      run.progress.companiesSaved += saved.skipped ? 0 : 1;
    }
    run.progress.completedSteps += 1;
    setRun(run, params.context);
    addEvent(run, {
      type: 'success',
      stage: 'saving_companies',
      message: `Prepared ${savedCompanies.length} companies for enrichment.`,
      payload: { persisted: run.progress.companiesSaved }
    }, params.context);

    updateStage(run, 'enriching_companies', params.context);
    const toEnrich = savedCompanies.slice(0, run.options.enrichmentLimit);
    for (const item of toEnrich) {
      if (!item.company.website) continue;
      addEvent(run, {
        type: 'info',
        stage: 'enriching_companies',
        message: `Enriching ${item.company.companyName}.`,
        payload: { companyName: item.company.companyName, website: item.company.website }
      }, params.context);

      const result = await enrichAndMaybePersist({
        campaign: campaignInput,
        strategy,
        company: item.company,
        campaignId: run.campaignId.startsWith('local-') ? undefined : run.campaignId,
        companyId: item.id,
        context: params.context,
        suppressions
      });

      run.progress.companiesEnriched += 1;
      if (result.score.status === 'Outreach Ready') run.progress.leadsReady += 1;
      setRun(run, params.context);
    }
    run.progress.completedSteps += 1;

    run.status = 'completed';
    run.stage = 'completed';
    run.completedAt = now();
    setRun(run, params.context);
    addEvent(run, {
      type: 'success',
      stage: 'completed',
      message: `Pipeline completed with ${run.progress.leadsReady} outreach-ready leads.`,
      payload: run.progress
    }, params.context);
  } catch (error) {
    run.status = 'failed';
    run.stage = 'failed';
    run.error = error instanceof Error ? error.message : 'Pipeline failed.';
    run.completedAt = now();
    setRun(run, params.context);
    addEvent(run, { type: 'error', stage: 'failed', message: run.error }, params.context);
  }
}

export async function startPipelineRun(params: {
  campaignId: string;
  discoveryLimit: number;
  enrichmentLimit: number;
  strategy?: CampaignStrategy;
  context?: RequestContext;
}) {
  const run: PipelineRun = {
    id: randomUUID(),
    organizationId: params.context?.organizationId,
    createdBy: params.context?.userId,
    campaignId: params.campaignId,
    status: 'queued',
    stage: 'queued',
    progress: {
      totalSteps: 3,
      completedSteps: 0,
      companiesDiscovered: 0,
      companiesSaved: 0,
      companiesEnriched: 0,
      leadsReady: 0
    },
    options: {
      discoveryLimit: params.discoveryLimit,
      enrichmentLimit: params.enrichmentLimit
    },
    createdAt: now(),
    updatedAt: now()
  };

  runs.set(run.id, run);
  events.set(run.id, []);
  if (persistenceConfigured()) {
    const saved = await insertRow('pipeline_runs', persistableRun(run, params.context));
    if (saved.error) throw saved.error;
  }
  addEvent(run, { type: 'info', stage: 'queued', message: 'Pipeline run queued.' }, params.context);

  if (env.PIPELINE_EXECUTION_MODE === 'inline' || !persistenceConfigured()) {
    setTimeout(() => {
      void processPipelineRun(run, params);
    }, 0);
  }

  return { run, events: events.get(run.id) ?? [] };
}

export async function getPipelineRun(runId: string, context?: RequestContext) {
  const run = runs.get(runId);
  if (run) return { run, events: events.get(runId) ?? [] };

  const storedRun = await getPipelineRunRecord(runId, context);
  if (storedRun.error) throw storedRun.error;
  if (!storedRun.data) return null;

  const storedEvents = await listPipelineRunEvents(runId, context);
  if (storedEvents.error) throw storedEvents.error;
  return { run: storedRun.data, events: storedEvents.data };
}

export async function getCampaignPipelineRuns(campaignId: string, context?: RequestContext) {
  const storedRuns = await listCampaignPipelineRuns(campaignId, context);
  if (storedRuns.error) throw storedRuns.error;
  return storedRuns.data;
}

export async function processNextQueuedPipelineRun(workerId: string) {
  const next = await getNextQueuedPipelineRun();
  if (next.error) throw next.error;
  if (!next.data) return null;

  const claimed = await claimQueuedPipelineRun(next.data, workerId);
  if (claimed.error) throw claimed.error;
  if (!claimed.data) return null;

  runs.set(claimed.data.id, claimed.data);
  events.set(claimed.data.id, events.get(claimed.data.id) ?? []);
  const context = contextFromRun(claimed.data);
  addEvent(claimed.data, {
    type: 'info',
    stage: 'loading_campaign',
    message: `Worker ${workerId} claimed pipeline run.`
  }, context);

  await processPipelineRun(claimed.data, { context });
  return claimed.data;
}
