import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import {
  AuditLog,
  CompanyCandidate,
  CrawlResult,
  EnrichedCompany,
  LeadFeedbackVerdict,
  LeadScore,
  PipelineEvent,
  PipelineRun,
  SuppressionEntry,
  SuppressionType
} from '../types/index.js';
import type { RequestContext } from '../utils/context.js';
import { normalizeSuppressionValue } from '../utils/suppression.js';

export const supabase = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false }
    })
  : null;

export function persistenceConfigured(): boolean {
  return Boolean(supabase);
}

export async function insertRow<T extends Record<string, unknown>>(table: string, row: T) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const { data, error } = await supabase.from(table).insert(row as any).select('*').single();
  return { data, error, skipped: false };
}

function tenantColumns(context?: RequestContext) {
  return {
    organization_id: context?.organizationId,
    created_by: context?.userId
  };
}

function applyTenantFilter(query: any, context?: RequestContext) {
  if (!context?.organizationId) return query;
  return query.eq('organization_id', context.organizationId);
}

export async function updateRow<T extends Record<string, unknown>>(table: string, id: string, values: T) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const { data, error } = await supabase.from(table).update(values as any).eq('id', id).select('*').single();
  return { data, error, skipped: false };
}

export async function getCampaign(id: string, context?: RequestContext) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const query = applyTenantFilter(supabase.from('campaigns').select('*').eq('id', id), context);
  const { data, error } = await query.single();
  return { data, error, skipped: false };
}

export async function getCompany(id: string, context?: RequestContext) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const query = applyTenantFilter(supabase.from('companies').select('*').eq('id', id), context);
  const { data, error } = await query.single();
  return { data, error, skipped: false };
}

export async function listCampaignCompanies(campaignId: string, context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };
  const query = applyTenantFilter(supabase
    .from('companies')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false }), context);
  const { data, error } = await query;
  return { data: data ?? [], error, skipped: false };
}

export async function listCampaignLeads(campaignId: string, context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };
  const query = applyTenantFilter(supabase
    .from('leads')
    .select('*, companies(company_name, website, location, industry, source, source_url)')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false }), context);
  const { data, error } = await query;
  return { data: data ?? [], error, skipped: false };
}

export async function upsertCompany(campaignId: string | null, company: CompanyCandidate, context?: RequestContext) {
  const row = {
    ...tenantColumns(context),
    campaign_id: campaignId,
    company_name: company.companyName,
    website: company.website,
    location: company.location,
    industry: company.industry,
    description: company.description,
    source: company.source,
    source_url: company.sourceUrl,
    match_reason: company.matchReason,
    discovery_query: company.discoveryQuery,
    confidence: company.confidence,
    raw: company
  };

  if (!supabase) return { data: null, error: null, skipped: true };
  if (!campaignId || !company.website) return insertRow('companies', row);

  const { data, error } = await supabase
    .from('companies')
    .upsert(row as any, { onConflict: 'campaign_id,website' })
    .select('*')
    .single();
  return { data, error, skipped: false };
}

export async function saveLead(params: {
  campaignId: string | null;
  companyId: string | null;
  enriched: EnrichedCompany;
  score: LeadScore;
  outreachDraft: string;
  crawl: CrawlResult;
  context?: RequestContext;
}) {
  const row = {
    ...tenantColumns(params.context),
    campaign_id: params.campaignId,
    company_id: params.companyId,
    emails: params.enriched.emails,
    phones: params.enriched.phones,
    contact_page: params.enriched.contactPage,
    social_links: params.enriched.socialLinks,
    contact_sources: params.enriched.contactSources,
    decision_maker_clues: params.enriched.decisionMakerClues,
    score: params.score,
    status: params.score.status,
    outreach_draft: params.outreachDraft,
    crawl_summary: {
      pagesCrawled: params.crawl.pages.length,
      skipped: params.crawl.skipped,
      robots: params.crawl.robots,
      warnings: params.crawl.warnings,
      policy: params.crawl.policy
    },
    raw: params.enriched,
    last_enriched_at: new Date().toISOString()
  };

  if (!supabase) return { data: null, error: null, skipped: true };
  if (!params.companyId) return insertRow('leads', row);

  const { data, error } = await supabase
    .from('leads')
    .upsert(row as any, { onConflict: 'company_id' })
    .select('*')
    .single();
  return { data, error, skipped: false };
}

export function mapCompanyRow(row: any): CompanyCandidate {
  return {
    companyName: row.company_name,
    website: row.website,
    location: row.location,
    industry: row.industry,
    description: row.description,
    source: row.source || 'supabase',
    sourceUrl: row.source_url,
    matchReason: row.match_reason,
    discoveryQuery: row.discovery_query,
    confidence: row.confidence
  };
}

export async function saveLeadFeedback(params: {
  leadId: string;
  campaignId?: string;
  verdict: LeadFeedbackVerdict;
  notes?: string;
  correctedStatus?: string;
  correctedFields?: Record<string, unknown>;
  context?: RequestContext;
}) {
  const row = {
    ...tenantColumns(params.context),
    lead_id: params.leadId,
    campaign_id: params.campaignId,
    verdict: params.verdict,
    notes: params.notes,
    corrected_status: params.correctedStatus,
    corrected_fields: params.correctedFields ?? {},
    reviewer_id: params.context?.userId
  };

  if (!supabase) return { data: null, error: null, skipped: true };
  const { data, error } = await supabase.from('lead_feedback').insert(row as any).select('*').single();
  return { data, error, skipped: false };
}

export async function getCampaignFeedbackSummary(campaignId: string, context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };
  const query = applyTenantFilter(supabase
    .from('lead_feedback')
    .select('verdict')
    .eq('campaign_id', campaignId), context);
  const { data, error } = await query;
  return { data: data ?? [], error, skipped: false };
}

export async function getMembership(userId: string, organizationId: string) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const { data, error } = await supabase
    .from('organization_memberships')
    .select('*')
    .eq('user_id', userId)
    .eq('organization_id', organizationId)
    .maybeSingle();
  return { data, error, skipped: false };
}

export async function listOrganizations(context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };

  if (context?.userId) {
    const { data, error } = await supabase
      .from('organization_memberships')
      .select('role, organization:organizations(*)')
      .eq('user_id', context.userId)
      .order('created_at', { ascending: true });

    return {
      data: (data ?? []).map((row: any) => ({
        ...row.organization,
        role: row.role
      })).filter((row: any) => row?.id),
      error,
      skipped: false
    };
  }

  if (context?.organizationId) {
    const { data, error } = await supabase
      .from('organizations')
      .select('*')
      .eq('id', context.organizationId)
      .maybeSingle();
    return { data: data ? [data] : [], error, skipped: false };
  }

  return { data: [], error: null, skipped: false };
}

export async function createOrganization(params: {
  name: string;
  slug?: string;
  context?: RequestContext;
}) {
  if (!supabase) return { data: null, error: null, skipped: true };

  const organizationInsert = await supabase
    .from('organizations')
    .insert({
      name: params.name,
      slug: params.slug,
      created_by: params.context?.userId
    })
    .select('*')
    .single();

  if (organizationInsert.error || !organizationInsert.data) {
    return { data: null, error: organizationInsert.error, skipped: false };
  }

  let membership = null;
  let membershipError = null;
  if (params.context?.userId) {
    const membershipInsert = await supabase
      .from('organization_memberships')
      .insert({
        organization_id: organizationInsert.data.id,
        user_id: params.context.userId,
        role: 'owner'
      })
      .select('*')
      .single();
    membership = membershipInsert.data;
    membershipError = membershipInsert.error;
  }

  return {
    data: {
      organization: organizationInsert.data,
      membership
    },
    error: membershipError,
    skipped: false
  };
}

async function countRows(table: string, organizationId: string, filters: Record<string, string> = {}) {
  if (!supabase) return { count: 0, error: null };
  let query = supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', organizationId);

  for (const [key, value] of Object.entries(filters)) {
    query = query.eq(key, value);
  }

  const { count, error } = await query;
  return { count: count ?? 0, error };
}

export async function getOrganizationDashboard(organizationId: string) {
  if (!supabase) return { data: null, error: null, skipped: true };

  const [campaigns, companies, leads, outreachReady, pipelineRuns, suppressions] = await Promise.all([
    countRows('campaigns', organizationId),
    countRows('companies', organizationId),
    countRows('leads', organizationId),
    countRows('leads', organizationId, { status: 'Outreach Ready' }),
    countRows('pipeline_runs', organizationId),
    countRows('suppression_entries', organizationId)
  ]);

  const error = campaigns.error || companies.error || leads.error || outreachReady.error || pipelineRuns.error || suppressions.error;
  return {
    data: {
      campaigns: campaigns.count,
      companies: companies.count,
      leads: leads.count,
      outreachReadyLeads: outreachReady.count,
      pipelineRuns: pipelineRuns.count,
      suppressions: suppressions.count
    },
    error,
    skipped: false
  };
}

export async function writeAuditLog(params: Omit<AuditLog, 'id' | 'createdAt'> & { context?: RequestContext }) {
  if (!supabase) return { data: null, error: null, skipped: true };

  const { data, error } = await supabase
    .from('audit_logs')
    .insert({
      organization_id: params.organizationId ?? params.context?.organizationId,
      actor_id: params.actorId ?? params.context?.userId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId,
      metadata: params.metadata ?? {}
    })
    .select('*')
    .single();

  return { data, error, skipped: false };
}

export async function listAuditLogs(organizationId: string, limit = 50) {
  if (!supabase) return { data: [], error: null, skipped: true };
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return { data: data ?? [], error, skipped: false };
}

function mapSuppressionRow(row: any): SuppressionEntry {
  return {
    id: row.id,
    organizationId: row.organization_id,
    type: row.type,
    value: row.value,
    normalizedValue: row.normalized_value,
    reason: row.reason,
    createdAt: row.created_at
  };
}

export async function listSuppressionEntries(context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };
  if (!context?.organizationId) return { data: [], error: null, skipped: false };

  const { data, error } = await supabase
    .from('suppression_entries')
    .select('*')
    .eq('organization_id', context.organizationId)
    .order('created_at', { ascending: false });

  return { data: (data ?? []).map(mapSuppressionRow), error, skipped: false };
}

export async function createSuppressionEntry(params: {
  organizationId: string;
  type: SuppressionType;
  value: string;
  reason?: string;
  context?: RequestContext;
}) {
  if (!supabase) return { data: null, error: null, skipped: true };

  const normalizedValue = normalizeSuppressionValue(params.type, params.value);
  const { data, error } = await supabase
    .from('suppression_entries')
    .upsert({
      organization_id: params.organizationId,
      created_by: params.context?.userId,
      type: params.type,
      value: params.value,
      normalized_value: normalizedValue,
      reason: params.reason
    }, { onConflict: 'organization_id,type,normalized_value' })
    .select('*')
    .single();

  return { data: data ? mapSuppressionRow(data) : null, error, skipped: false };
}

export async function deleteSuppressionEntry(organizationId: string, suppressionId: string) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const { data, error } = await supabase
    .from('suppression_entries')
    .delete()
    .eq('organization_id', organizationId)
    .eq('id', suppressionId)
    .select('*')
    .maybeSingle();
  return { data: data ? mapSuppressionRow(data) : null, error, skipped: false };
}

export function mapPipelineRunRow(row: any): PipelineRun {
  return {
    id: row.id,
    organizationId: row.organization_id,
    createdBy: row.created_by,
    campaignId: row.campaign_id,
    status: row.status,
    stage: row.stage,
    progress: row.progress,
    options: row.options,
    error: row.error,
    workerId: row.worker_id,
    claimedAt: row.claimed_at,
    attempts: row.attempts,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapPipelineEventRow(row: any): PipelineEvent {
  return {
    id: row.id,
    runId: row.run_id,
    type: row.type,
    stage: row.stage,
    message: row.message,
    payload: row.payload,
    createdAt: row.created_at
  };
}

export async function getPipelineRunRecord(runId: string, context?: RequestContext) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const query = applyTenantFilter(supabase
    .from('pipeline_runs')
    .select('*')
    .eq('id', runId), context);
  const { data, error } = await query.maybeSingle();
  return { data: data ? mapPipelineRunRow(data) : null, error, skipped: false };
}

export async function listPipelineRunEvents(runId: string, context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };
  const query = applyTenantFilter(supabase
    .from('pipeline_events')
    .select('*')
    .eq('run_id', runId)
    .order('created_at', { ascending: true }), context);
  const { data, error } = await query;
  return { data: (data ?? []).map(mapPipelineEventRow), error, skipped: false };
}

export async function listCampaignPipelineRuns(campaignId: string, context?: RequestContext) {
  if (!supabase) return { data: [], error: null, skipped: true };
  const query = applyTenantFilter(supabase
    .from('pipeline_runs')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false }), context);
  const { data, error } = await query;
  return { data: (data ?? []).map(mapPipelineRunRow), error, skipped: false };
}

export async function getNextQueuedPipelineRun() {
  if (!supabase) return { data: null, error: null, skipped: true };
  const { data, error } = await supabase
    .from('pipeline_runs')
    .select('*')
    .eq('status', 'queued')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  return { data: data ? mapPipelineRunRow(data) : null, error, skipped: false };
}

export async function claimQueuedPipelineRun(run: PipelineRun, workerId: string) {
  if (!supabase) return { data: null, error: null, skipped: true };
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('pipeline_runs')
    .update({
      status: 'running',
      stage: 'loading_campaign',
      worker_id: workerId,
      claimed_at: now,
      started_at: now,
      attempts: (run.attempts ?? 0) + 1,
      updated_at: now
    })
    .eq('id', run.id)
    .eq('status', 'queued')
    .select('*')
    .maybeSingle();
  return { data: data ? mapPipelineRunRow(data) : null, error, skipped: false };
}

export async function countRowsCreatedSince(table: string, organizationId: string, sinceIso: string) {
  if (!supabase) return { count: 0, error: null, skipped: true };
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', organizationId)
    .gte('created_at', sinceIso);
  return { count: count ?? 0, error, skipped: false };
}
