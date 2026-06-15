import { CampaignInput, CampaignStrategy } from '../types/index.js';
import { CampaignStrategySchema } from '../validation/schemas.js';
import { getJsonFromOpenAI } from './openai.service.js';

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function boundedQuery(query: string): string {
  return query.replace(/\s+/g, ' ').trim().slice(0, 180);
}

export function buildSearchQueries(input: CampaignInput): string[] {
  const customer = input.targetCustomer || input.industries?.join(' ') || 'B2B companies';
  const industries = input.industries?.length ? input.industries : [customer];
  const priorityIndustries = industries.slice(0, 6);
  const broadCustomerQueries = input.industries?.length ? [] : [`${customer} ${input.targetRegion} business contact`];

  return unique([
    ...priorityIndustries.flatMap((industry) => [
      `${industry} ${input.targetRegion} official website contact`,
      `${industry} ${input.targetRegion} contact page`
    ]),
    ...broadCustomerQueries
  ].map(boundedQuery)).slice(0, 8);
}

export async function generateCampaignStrategy(input: CampaignInput): Promise<CampaignStrategy> {
  const fallback: CampaignStrategy = {
    campaignName: input.name || `${input.whatYouSell} campaign`,
    icpSummary: `${input.targetCustomer || 'Target customers'} in ${input.targetRegion} who need help with ${input.painPointSolved}.`,
    targetIndustries: input.industries?.length ? input.industries : ['General B2B'],
    buyerPersonas: (input.buyerJobTitles?.length ? input.buyerJobTitles : ['Owner', 'Founder', 'Operations Manager']).map((title, index) => ({
      title,
      priority: index + 1,
      reason: `Likely to care about ${input.painPointSolved}`
    })),
    searchQueries: buildSearchQueries(input),
    leadQualityRules: [
      'Company must be in the target region.',
      'Company must have a real website or public business listing.',
      'Company must show evidence of matching the target industry or customer type.',
      'Lead is not outreach-ready until public contact information or a relevant buyer role is found.',
      'Never use LinkedIn scraping, private databases, or guessed contact details.'
    ],
    negativeFilters: unique([
      'jobs',
      'careers',
      'jobcentre',
      'government',
      'council',
      'data portal',
      'directory listing',
      'news article only',
      'directory page without company website',
      'linkedin.com',
      ...(input.excludedSegments ?? []),
      ...(input.negativeKeywords ?? [])
    ]),
    qualificationQuestions: [
      `Does the company clearly operate in ${input.targetRegion}?`,
      `Does the public website indicate a need related to ${input.painPointSolved}?`,
      `Is there a public business contact route suitable for ${input.campaignGoal}?`
    ],
    disallowedSources: ['linkedin.com', 'private databases', 'login-gated pages'],
    scoringWeights: input.scoringWeights ?? { fit: 0.45, contact: 0.35, confidence: 0.2 },
    minimumOutreachScore: input.minimumOutreachScore ?? 75
  };

  const generated = await getJsonFromOpenAI<CampaignStrategy>(
    [
      'You are LeadMint, a compliant B2B lead generation strategist.',
      'Return strict JSON only.',
      'Build a practical ICP, buyer personas, search strategy, quality rules, qualification questions, and negative filters.',
      'Use public company websites and search results only.',
      'Do not include LinkedIn scraping, private databases, guessed contacts, or unverifiable facts.'
    ].join(' '),
    JSON.stringify(input),
    fallback
  );

  const parsed = CampaignStrategySchema.safeParse(generated);
  if (parsed.success) return parsed.data;

  return CampaignStrategySchema.parse(fallback);
}
