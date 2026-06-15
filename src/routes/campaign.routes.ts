import { randomUUID } from 'crypto';
import { Router } from 'express';
import {
  getCampaign,
  getCompany,
  insertRow,
  listCampaignCompanies,
  listCampaignLeads,
  mapCompanyRow,
  persistenceConfigured,
  saveLeadFeedback,
  upsertCompany,
  getCampaignFeedbackSummary,
  writeAuditLog
} from '../db/supabase.js';
import { generateCampaignStrategy } from '../services/campaign.service.js';
import { discoverCompanies } from '../services/search.service.js';
import { leadsToCsv } from '../services/export.service.js';
import { enrichAndMaybePersist } from '../services/lead-workflow.service.js';
import { getCampaignPipelineRuns, getPipelineRun, startPipelineRun } from '../services/pipeline.service.js';
import { assertMonthlyUsageAvailable } from '../services/usage.service.js';
import { CampaignInput, CampaignStrategy, CompanyCandidate } from '../types/index.js';
import { asyncHandler, sendData } from '../utils/api.js';
import type { RequestContext } from '../utils/context.js';
import { badRequest, notFound } from '../utils/errors.js';
import {
  CampaignInputSchema,
  DiscoverCompaniesSchema,
  EnrichCompanySchema,
  LeadExportBodySchema,
  LeadFeedbackSchema,
  StartPipelineRunSchema
} from '../validation/schemas.js';

export const campaignRouter = Router();

function routeParam(value: string | string[] | undefined, name: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  throw badRequest(`Route parameter "${name}" is required.`);
}

async function loadStoredCampaign(id: string, context?: RequestContext) {
  const result = await getCampaign(id, context);
  if (result.skipped) throw badRequest('Supabase is required to load stored campaigns by ID.');
  if (result.error) throw result.error;
  if (!result.data) throw notFound('Campaign not found.');
  return result.data as any;
}

campaignRouter.post('/campaigns', asyncHandler(async (req, res) => {
  const input = CampaignInputSchema.parse(req.body) as CampaignInput;
  await assertMonthlyUsageAvailable('campaigns', res.locals.requestContext);
  const strategy = await generateCampaignStrategy(input);

  const saved = await insertRow('campaigns', {
    organization_id: res.locals.requestContext?.organizationId,
    created_by: res.locals.requestContext?.userId,
    name: strategy.campaignName,
    input,
    strategy,
    scoring_weights: strategy.scoringWeights,
    minimum_outreach_score: strategy.minimumOutreachScore
  });

  if (saved.error) throw saved.error;

  const campaign = saved.data || { id: `local-${randomUUID()}`, name: strategy.campaignName, input, strategy };

  void writeAuditLog({
    organizationId: res.locals.requestContext?.organizationId,
    action: 'campaign.created',
    entityType: 'campaign',
    entityId: (campaign as any).id?.startsWith?.('local-') ? undefined : (campaign as any).id,
    metadata: { name: strategy.campaignName, targetRegion: input.targetRegion },
    context: res.locals.requestContext
  });

  return sendData(res, { campaign }, {
    persistence: saved.skipped ? 'skipped: Supabase env vars not configured' : 'saved'
  }, 201);
}));

campaignRouter.get('/campaigns/:id', asyncHandler(async (req, res) => {
  const id = routeParam(req.params.id, 'id');
  const campaign = await loadStoredCampaign(id, res.locals.requestContext);
  return sendData(res, { campaign });
}));

campaignRouter.post('/campaigns/:id/discover-companies', asyncHandler(async (req, res) => {
  const id = routeParam(req.params.id, 'id');
  const body = DiscoverCompaniesSchema.parse(req.body ?? {});

  let strategy = body.strategy as CampaignStrategy | undefined;
  if (!strategy) {
    const campaign = await loadStoredCampaign(id, res.locals.requestContext);
    strategy = campaign.strategy as CampaignStrategy;
  }

  const companies = await discoverCompanies(strategy, body.limit);
  const savedCompanies = [];
  const campaignId = id.startsWith('local-') ? null : id;

  for (const company of companies) {
    const saved = await upsertCompany(campaignId, company, res.locals.requestContext);
    if (saved.error) throw saved.error;
    savedCompanies.push(saved.data || company);
  }

  return sendData(res, { companies: savedCompanies }, {
    count: savedCompanies.length,
    persistence: persistenceConfigured() && campaignId ? 'saved' : 'skipped: Supabase env vars not configured'
  });
}));

campaignRouter.get('/campaigns/:id/companies', asyncHandler(async (req, res) => {
  const id = routeParam(req.params.id, 'id');
  const result = await listCampaignCompanies(id, res.locals.requestContext);
  if (result.error) throw result.error;
  return sendData(res, { companies: result.data }, {
    count: result.data.length,
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));

campaignRouter.post('/campaigns/:id/pipeline-runs', asyncHandler(async (req, res) => {
  const campaignId = routeParam(req.params.id, 'id');
  const body = StartPipelineRunSchema.parse(req.body ?? {});
  await assertMonthlyUsageAvailable('pipeline_runs', res.locals.requestContext);
  const result = await startPipelineRun({
    campaignId,
    discoveryLimit: body.discoveryLimit,
    enrichmentLimit: body.enrichmentLimit,
    strategy: body.strategy as CampaignStrategy | undefined,
    context: res.locals.requestContext
  });

  void writeAuditLog({
    organizationId: res.locals.requestContext?.organizationId,
    action: 'pipeline_run.started',
    entityType: 'pipeline_run',
    entityId: result.run.id,
    metadata: { campaignId, discoveryLimit: body.discoveryLimit, enrichmentLimit: body.enrichmentLimit },
    context: res.locals.requestContext
  });

  return sendData(res, result, {
    persistence: persistenceConfigured() ? 'saved' : 'in_memory',
    pollingPath: `/api/pipeline-runs/${result.run.id}`
  }, 202);
}));

campaignRouter.get('/campaigns/:id/pipeline-runs', asyncHandler(async (req, res) => {
  const campaignId = routeParam(req.params.id, 'id');
  const runs = await getCampaignPipelineRuns(campaignId, res.locals.requestContext);
  return sendData(res, { runs }, {
    count: runs.length,
    persistence: persistenceConfigured() ? 'loaded' : 'skipped: Supabase env vars not configured'
  });
}));

campaignRouter.get('/pipeline-runs/:id', asyncHandler(async (req, res) => {
  const runId = routeParam(req.params.id, 'id');
  const result = await getPipelineRun(runId, res.locals.requestContext);
  if (!result) throw notFound('Pipeline run not found.');
  return sendData(res, result);
}));

campaignRouter.post('/campaigns/:campaignId/companies/:companyId/enrich', asyncHandler(async (req, res) => {
  const campaignId = routeParam(req.params.campaignId, 'campaignId');
  const companyId = routeParam(req.params.companyId, 'companyId');
  const campaign = await loadStoredCampaign(campaignId, res.locals.requestContext);
  const companyResult = await getCompany(companyId, res.locals.requestContext);
  if (companyResult.skipped) throw badRequest('Supabase is required to enrich stored companies by ID.');
  if (companyResult.error) throw companyResult.error;
  if (!companyResult.data) throw notFound('Company not found.');

  const result = await enrichAndMaybePersist({
    campaign: campaign.input as CampaignInput,
    strategy: campaign.strategy as CampaignStrategy,
    company: mapCompanyRow(companyResult.data),
    campaignId,
    companyId,
    context: res.locals.requestContext
  });

  return sendData(res, result);
}));

campaignRouter.post('/companies/enrich', asyncHandler(async (req, res) => {
  const body = EnrichCompanySchema.parse(req.body);
  const result = await enrichAndMaybePersist({
    campaign: body.campaign as CampaignInput,
    strategy: body.strategy as CampaignStrategy,
    company: body.company as CompanyCandidate,
    campaignId: body.campaignId,
    companyId: body.companyId,
    context: res.locals.requestContext
  });

  return sendData(res, result);
}));

campaignRouter.get('/campaigns/:id/leads', asyncHandler(async (req, res) => {
  const id = routeParam(req.params.id, 'id');
  const result = await listCampaignLeads(id, res.locals.requestContext);
  if (result.error) throw result.error;
  return sendData(res, { leads: result.data }, {
    count: result.data.length,
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));

campaignRouter.get('/campaigns/:id/leads/export.csv', asyncHandler(async (req, res) => {
  const id = routeParam(req.params.id, 'id');
  const result = await listCampaignLeads(id, res.locals.requestContext);
  if (result.skipped) throw badRequest('Supabase is required to export stored campaign leads.');
  if (result.error) throw result.error;

  const csv = leadsToCsv(result.data as Record<string, any>[]);
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="leadmint-campaign-${id}-leads.csv"`);
  return res.status(200).send(csv);
}));

campaignRouter.post('/leads/export.csv', asyncHandler(async (req, res) => {
  const body = LeadExportBodySchema.parse(req.body ?? {});
  const csv = leadsToCsv(body.leads);
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', 'attachment; filename="leadmint-leads.csv"');
  return res.status(200).send(csv);
}));

campaignRouter.post('/leads/:id/feedback', asyncHandler(async (req, res) => {
  const leadId = routeParam(req.params.id, 'id');
  const body = LeadFeedbackSchema.parse(req.body ?? {});
  const saved = await saveLeadFeedback({
    leadId,
    campaignId: body.campaignId,
    verdict: body.verdict,
    notes: body.notes,
    correctedStatus: body.correctedStatus,
    correctedFields: body.correctedFields,
    context: res.locals.requestContext
  });
  if (saved.error) throw saved.error;

  void writeAuditLog({
    organizationId: res.locals.requestContext?.organizationId,
    action: 'lead.feedback_created',
    entityType: 'lead',
    entityId: leadId,
    metadata: { verdict: body.verdict, campaignId: body.campaignId },
    context: res.locals.requestContext
  });

  return sendData(res, { feedback: saved.data || { leadId, ...body } }, {
    persistence: saved.skipped ? 'skipped: Supabase env vars not configured' : 'saved'
  }, 201);
}));

campaignRouter.get('/campaigns/:id/feedback-summary', asyncHandler(async (req, res) => {
  const campaignId = routeParam(req.params.id, 'id');
  const result = await getCampaignFeedbackSummary(campaignId, res.locals.requestContext);
  if (result.error) throw result.error;

  const summary = (result.data as Array<{ verdict: string }>).reduce<Record<string, number>>((acc, item) => {
    acc[item.verdict] = (acc[item.verdict] ?? 0) + 1;
    return acc;
  }, {});

  return sendData(res, { summary }, {
    count: result.data.length,
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));
