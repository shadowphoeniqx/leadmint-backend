import { listSuppressionEntries, saveLead, upsertCompany } from '../db/supabase.js';
import { CampaignInput, CampaignStrategy, CompanyCandidate, SuppressionEntry } from '../types/index.js';
import type { RequestContext } from '../utils/context.js';
import { badRequest } from '../utils/errors.js';
import { applyContactSuppressions, isCompanySuppressed } from '../utils/suppression.js';
import { crawlWebsite } from './crawler.service.js';
import { enrichCompany } from './enrichment.service.js';
import { draftOutreach } from './outreach.service.js';
import { scoreLead } from './scoring.service.js';

export async function enrichAndMaybePersist(params: {
  campaign: CampaignInput;
  strategy: CampaignStrategy;
  company: CompanyCandidate;
  campaignId?: string;
  companyId?: string;
  context?: RequestContext;
  persist?: boolean;
  suppressions?: SuppressionEntry[];
}) {
  if (!params.company.website) {
    throw badRequest('Company website is required for enrichment.');
  }

  const suppressionResult = params.suppressions
    ? { data: params.suppressions, error: null }
    : await listSuppressionEntries(params.context);
  if (suppressionResult.error) throw suppressionResult.error;
  const suppressions = suppressionResult.data ?? [];

  if (isCompanySuppressed(params.company, suppressions)) {
    throw badRequest('Company is on the organization suppression list.');
  }

  const crawl = await crawlWebsite(params.company.website);
  const enriched = applyContactSuppressions(enrichCompany(params.company, crawl), suppressions);
  const score = scoreLead(params.strategy, enriched);
  const outreachDraft = await draftOutreach(params.campaign, enriched, score);

  let persistedCompanyId = params.companyId;
  let savedLead = null;
  let persistence = 'skipped: Supabase env vars not configured';

  if (params.persist !== false && params.campaignId) {
    if (!persistedCompanyId) {
      const companySave = await upsertCompany(params.campaignId, enriched, params.context);
      if (companySave.error) throw companySave.error;
      persistedCompanyId = (companySave.data as any)?.id;
      if (companySave.skipped) persistence = 'skipped: Supabase env vars not configured';
    }

    const leadSave = await saveLead({
      campaignId: params.campaignId,
      companyId: persistedCompanyId ?? null,
      enriched,
      score,
      outreachDraft,
      crawl,
      context: params.context
    });
    if (leadSave.error) throw leadSave.error;
    savedLead = leadSave.data;
    persistence = leadSave.skipped ? persistence : 'saved';
  }

  return {
    crawlSummary: {
      pagesCrawled: crawl.pages.length,
      skipped: crawl.skipped,
      robots: crawl.robots,
      warnings: crawl.warnings,
      policy: crawl.policy
    },
    enriched,
    score,
    outreachDraft,
    savedLead,
    persistence
  };
}
