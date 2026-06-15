import { z } from 'zod';

const trimmedString = z.string().trim();
const requiredText = (min = 2, max = 500) => trimmedString.min(min).max(max);
const optionalText = (max = 500) => trimmedString.max(max).optional();
const cleanStringArray = z.array(trimmedString.min(1).max(160)).max(30).optional().default([]);

export const ScoringWeightsSchema = z.object({
  fit: z.coerce.number().min(0).max(1),
  contact: z.coerce.number().min(0).max(1),
  confidence: z.coerce.number().min(0).max(1)
}).refine((weights) => {
  const total = weights.fit + weights.contact + weights.confidence;
  return total > 0.99 && total < 1.01;
}, { message: 'Scoring weights must add up to 1.0.' });

export const CampaignInputSchema = z.object({
  name: optionalText(120),
  whatYouSell: requiredText(3, 500),
  targetCustomer: optionalText(300),
  targetRegion: requiredText(2, 160),
  industries: cleanStringArray,
  companySize: optionalText(120),
  buyerJobTitles: cleanStringArray,
  pricePoint: optionalText(120),
  valueProposition: optionalText(600),
  mustHaveSignals: cleanStringArray,
  excludedSegments: cleanStringArray,
  negativeKeywords: cleanStringArray,
  preferredContactMethods: z.array(z.enum(['email', 'phone', 'contact_form'])).max(3).optional().default(['email']),
  scoringWeights: ScoringWeightsSchema.optional(),
  minimumOutreachScore: z.coerce.number().int().min(1).max(100).optional().default(75),
  painPointSolved: requiredText(3, 600),
  campaignGoal: requiredText(3, 240)
});

export const BuyerPersonaSchema = z.object({
  title: requiredText(2, 120),
  priority: z.coerce.number().int().min(1).max(10),
  reason: requiredText(3, 300)
});

export const CampaignStrategySchema = z.object({
  campaignName: requiredText(2, 120),
  icpSummary: requiredText(10, 1000),
  targetIndustries: z.array(requiredText(2, 120)).min(1).max(20),
  buyerPersonas: z.array(BuyerPersonaSchema).min(1).max(12),
  searchQueries: z.array(requiredText(5, 180)).min(1).max(20),
  leadQualityRules: z.array(requiredText(5, 240)).min(1).max(20),
  negativeFilters: z.array(requiredText(2, 160)).max(30).default([]),
  qualificationQuestions: z.array(requiredText(5, 240)).max(20).optional().default([]),
  disallowedSources: z.array(requiredText(2, 120)).max(20).optional().default(['linkedin.com']),
  scoringWeights: ScoringWeightsSchema.optional(),
  minimumOutreachScore: z.coerce.number().int().min(1).max(100).optional().default(75)
});

export const CompanyCandidateSchema = z.object({
  companyName: requiredText(1, 160),
  website: optionalText(500),
  location: optionalText(160),
  industry: optionalText(160),
  description: optionalText(1000),
  source: requiredText(1, 80).default('manual'),
  sourceUrl: optionalText(500),
  matchReason: optionalText(500),
  discoveryQuery: optionalText(180),
  confidence: z.coerce.number().min(0).max(1).optional()
});

export const DiscoverCompaniesSchema = z.object({
  strategy: CampaignStrategySchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

export const EnrichCompanySchema = z.object({
  campaignId: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(),
  campaign: CampaignInputSchema,
  strategy: CampaignStrategySchema,
  company: CompanyCandidateSchema
});

export const LeadExportBodySchema = z.object({
  leads: z.array(z.record(z.string(), z.unknown())).min(1).max(500)
});

export const StartPipelineRunSchema = z.object({
  strategy: CampaignStrategySchema.optional(),
  discoveryLimit: z.coerce.number().int().min(1).max(50).default(20),
  enrichmentLimit: z.coerce.number().int().min(0).max(50).default(10)
});

export const LeadFeedbackSchema = z.object({
  campaignId: z.string().uuid().optional(),
  verdict: z.enum(['good_fit', 'bad_fit', 'bad_contact', 'wrong_industry', 'duplicate', 'do_not_contact']),
  notes: optionalText(1000),
  correctedStatus: z.enum(['Prospect Company', 'Needs Enrichment', 'Enriched Lead', 'Verified Lead', 'Outreach Ready']).optional(),
  correctedFields: z.record(z.string(), z.unknown()).optional().default({})
});

export const CreateOrganizationSchema = z.object({
  name: requiredText(2, 120),
  slug: optionalText(80)
    .transform((value) => value?.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, ''))
});

export const SuppressionEntrySchema = z.object({
  type: z.enum(['domain', 'website', 'email', 'company']),
  value: requiredText(2, 500),
  reason: optionalText(500)
});

export const AuditLogQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50)
});
