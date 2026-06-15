export type CampaignInput = {
  name?: string;
  whatYouSell: string;
  targetCustomer?: string;
  targetRegion: string;
  industries?: string[];
  companySize?: string;
  buyerJobTitles?: string[];
  pricePoint?: string;
  valueProposition?: string;
  mustHaveSignals?: string[];
  excludedSegments?: string[];
  negativeKeywords?: string[];
  preferredContactMethods?: Array<'email' | 'phone' | 'contact_form'>;
  scoringWeights?: ScoringWeights;
  minimumOutreachScore?: number;
  painPointSolved: string;
  campaignGoal: string;
};

export type ScoringWeights = {
  fit: number;
  contact: number;
  confidence: number;
};

export type CampaignStrategy = {
  campaignName: string;
  icpSummary: string;
  targetIndustries: string[];
  buyerPersonas: Array<{ title: string; priority: number; reason: string }>;
  searchQueries: string[];
  leadQualityRules: string[];
  negativeFilters: string[];
  qualificationQuestions?: string[];
  disallowedSources?: string[];
  scoringWeights?: ScoringWeights;
  minimumOutreachScore?: number;
};

export type CompanyCandidate = {
  companyName: string;
  website?: string;
  location?: string;
  industry?: string;
  description?: string;
  source: string;
  sourceUrl?: string;
  matchReason?: string;
  discoveryQuery?: string;
  confidence?: number;
};

export type CrawlSkippedReason =
  | 'invalid_url'
  | 'unsafe_url'
  | 'blocked_domain'
  | 'blocked_by_robots'
  | 'robots_unavailable'
  | 'login_or_private'
  | 'duplicate'
  | 'non_html'
  | 'too_large'
  | 'fetch_failed'
  | 'page_limit';

export type CrawlSkipped = {
  url: string;
  reason: CrawlSkippedReason;
  detail?: string;
};

export type CrawlRobotsCheck = {
  url: string;
  robotsUrl: string;
  allowed: boolean;
  status: 'allowed' | 'disallowed' | 'not_found' | 'unavailable' | 'error';
  crawlDelayMs?: number;
};

export type CrawledPage = {
  url: string;
  title?: string;
  text: string;
  emails: string[];
  phones: string[];
  links: string[];
  externalLinks: string[];
  statusCode: number;
  contentType: string;
  bytesRead: number;
};

export type CrawlResult = {
  companyId?: string;
  website: string;
  pages: CrawledPage[];
  skipped: CrawlSkipped[];
  robots: CrawlRobotsCheck[];
  warnings: string[];
  policy: {
    userAgent: string;
    maxPages: number;
    timeoutMs: number;
    delayMs: number;
    maxBytes: number;
  };
};

export type ContactSource = {
  type: 'email' | 'phone';
  value: string;
  sourceUrl: string;
  sourceTitle?: string;
  confidence: 'public_page' | 'mailto_link' | 'tel_link';
};

export type EnrichedCompany = CompanyCandidate & {
  emails: string[];
  phones: string[];
  contactPage?: string;
  socialLinks: string[];
  contactSources: ContactSource[];
  decisionMakerClues: string[];
  enrichmentNotes: string[];
  crawlWarnings: string[];
  pagesCrawled: number;
};

export type LeadScore = {
  fitScore: number;
  contactScore: number;
  confidenceScore: number;
  totalScore: number;
  grade: 'A' | 'B' | 'C' | 'D';
  status: 'Prospect Company' | 'Needs Enrichment' | 'Enriched Lead' | 'Verified Lead' | 'Outreach Ready';
  scoringVersion: string;
  weights: ScoringWeights;
  reasons: string[];
  missingData: string[];
  warnings: string[];
};

export type PipelineRunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type PipelineRunStage =
  | 'queued'
  | 'loading_campaign'
  | 'discovering_companies'
  | 'saving_companies'
  | 'enriching_companies'
  | 'completed'
  | 'failed';

export type PipelineRun = {
  id: string;
  organizationId?: string;
  createdBy?: string;
  campaignId: string;
  status: PipelineRunStatus;
  stage: PipelineRunStage;
  progress: {
    totalSteps: number;
    completedSteps: number;
    companiesDiscovered: number;
    companiesSaved: number;
    companiesEnriched: number;
    leadsReady: number;
  };
  options: {
    discoveryLimit: number;
    enrichmentLimit: number;
  };
  error?: string;
  workerId?: string;
  claimedAt?: string;
  attempts?: number;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type PipelineEvent = {
  id: string;
  runId: string;
  type: 'info' | 'success' | 'warning' | 'error';
  stage: PipelineRunStage;
  message: string;
  payload?: Record<string, unknown>;
  createdAt: string;
};

export type LeadFeedbackVerdict =
  | 'good_fit'
  | 'bad_fit'
  | 'bad_contact'
  | 'wrong_industry'
  | 'duplicate'
  | 'do_not_contact';

export type OrganizationRole = 'owner' | 'admin' | 'member' | 'viewer';

export type SuppressionType = 'domain' | 'website' | 'email' | 'company';

export type SuppressionEntry = {
  id?: string;
  organizationId?: string;
  type: SuppressionType;
  value: string;
  normalizedValue: string;
  reason?: string;
  createdAt?: string;
};

export type AuditLog = {
  id?: string;
  organizationId?: string;
  actorId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
};
