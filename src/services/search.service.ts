import { env } from '../config/env.js';
import { CampaignStrategy, CompanyCandidate } from '../types/index.js';
import { failedDependency } from '../utils/errors.js';
import { fetchWithTimeout, hostnameWithoutWww, isBlockedHost, normalizePublicHttpUrl, originUrl } from '../utils/http.js';

type SearchResult = { title?: string; url?: string; content?: string; score?: number };

const BLOCKED_DISCOVERY_HOSTS = [
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'yelp.com',
  'trustpilot.com',
  'crunchbase.com',
  'jobcentreguide.co.uk',
  'gov.uk',
  'data.gov',
  'data.ct.gov'
];

const DEFAULT_NEGATIVE_RESULT_TERMS = [
  'jobcentre',
  'job center',
  'jobs',
  'careers',
  'government',
  'council',
  'open data',
  'data portal',
  'dataset',
  'directory'
];

const NEGATIVE_PATH_PARTS = [
  '/jobs',
  '/careers',
  '/news',
  '/blog',
  '/press',
  '/events',
  '/login',
  '/signin',
  '/signup'
];

export class RealSearchProviderRequiredError extends Error {
  constructor() {
    super('LeadMint is configured to use real leads only. Set SEARCH_PROVIDER=tavily and provide TAVILY_API_KEY before running company discovery.');
    this.name = 'RealSearchProviderRequiredError';
  }
}

function companyNameFromTitle(title = '', website?: string): string {
  const cleaned = title
    .replace(/[-|].*$/, '')
    .replace(/\b(Home|Contact|About Us|Official Website|Homepage)\b/gi, '')
    .trim()
    .slice(0, 100);

  if (cleaned) return cleaned;
  if (!website) return 'Unknown company';
  return hostnameWithoutWww(new URL(website).hostname).split('.')[0] || 'Unknown company';
}

function isBlockedDiscoveryHost(hostname: string, strategy: CampaignStrategy): boolean {
  const normalized = hostnameWithoutWww(hostname);
  const blockedByPolicy = isBlockedHost(normalized);
  const blockedByDiscovery = BLOCKED_DISCOVERY_HOSTS.some((host) => normalized === host || normalized.endsWith(`.${host}`));
  const blockedByStrategy = (strategy.disallowedSources ?? []).some((source) => {
    const cleaned = source.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    return cleaned && (normalized === cleaned || normalized.endsWith(`.${cleaned}`));
  });

  return blockedByPolicy || blockedByDiscovery || blockedByStrategy;
}

function normalizeCompanyWebsite(resultUrl: string, strategy: CampaignStrategy): string | null {
  const normalized = normalizePublicHttpUrl(resultUrl);
  if (!normalized) return null;

  const url = new URL(normalized);
  if (isBlockedDiscoveryHost(url.hostname, strategy)) return null;
  if (NEGATIVE_PATH_PARTS.some((part) => url.pathname.toLowerCase().includes(part))) return null;
  if (/\.(pdf|doc|docx|ppt|pptx|xls|xlsx|zip)$/i.test(url.pathname)) return null;

  return originUrl(url.toString());
}

function isNegativeResult(result: SearchResult, strategy: CampaignStrategy): boolean {
  const combined = `${result.title ?? ''} ${result.url ?? ''} ${result.content ?? ''}`.toLowerCase();
  const terms = [...DEFAULT_NEGATIVE_RESULT_TERMS, ...(strategy.negativeFilters ?? [])]
    .map((term) => term.toLowerCase().trim())
    .filter(Boolean);
  return terms.some((term) => combined.includes(term));
}

function buildProviderQueries(strategy: CampaignStrategy): string[] {
  return strategy.searchQueries
    .map((query) => `${query} -site:linkedin.com -site:facebook.com -site:instagram.com`)
    .slice(0, 6);
}

export async function discoverCompanies(strategyOrQueries: CampaignStrategy | string[], limit = 10): Promise<CompanyCandidate[]> {
  if (env.SEARCH_PROVIDER === 'tavily' && env.TAVILY_API_KEY) {
    const strategy = Array.isArray(strategyOrQueries)
      ? {
          campaignName: 'Ad hoc discovery',
          icpSummary: '',
          targetIndustries: ['General B2B'],
          buyerPersonas: [{ title: 'Owner', priority: 1, reason: 'Default buyer persona' }],
          searchQueries: strategyOrQueries,
          leadQualityRules: ['Must match the search query.'],
          negativeFilters: ['linkedin.com'],
          disallowedSources: ['linkedin.com']
        }
      : strategyOrQueries;
    return discoverWithTavily(strategy, limit);
  }

  throw failedDependency(new RealSearchProviderRequiredError().message);
}

async function discoverWithTavily(strategy: CampaignStrategy, limit: number): Promise<CompanyCandidate[]> {
  const seenHosts = new Set<string>();
  const candidates: CompanyCandidate[] = [];

  for (const query of buildProviderQueries(strategy)) {
    const response = await fetchWithTimeout('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: env.TAVILY_API_KEY,
        query,
        search_depth: 'basic',
        max_results: Math.min(limit * 2, 20),
        include_answer: false,
        include_raw_content: false
      })
    }, env.CRAWLER_TIMEOUT_MS);

    if (!response.ok) continue;
    const json = await response.json() as { results?: SearchResult[] };

    for (const result of json.results ?? []) {
      if (!result.url) continue;
      if (isNegativeResult(result, strategy)) continue;
      const website = normalizeCompanyWebsite(result.url, strategy);
      if (!website) continue;

      const hostname = hostnameWithoutWww(new URL(website).hostname);
      if (seenHosts.has(hostname)) continue;
      seenHosts.add(hostname);

      candidates.push({
        companyName: companyNameFromTitle(result.title, website),
        website,
        description: result.content?.slice(0, 1000),
        source: 'tavily',
        sourceUrl: result.url,
        matchReason: `Matched search query: ${query.replace(/ -site:.+$/, '')}`,
        discoveryQuery: query,
        confidence: typeof result.score === 'number' ? Math.max(0, Math.min(result.score, 1)) : undefined
      });

      if (candidates.length >= limit) return candidates;
    }
  }

  return candidates;
}
