import { CampaignStrategy, EnrichedCompany, LeadScore, ScoringWeights } from '../types/index.js';
import { looksGenericEmail } from '../utils/extractors.js';

const SCORING_VERSION = '2026-06-07-v2';
const DEFAULT_WEIGHTS: ScoringWeights = { fit: 0.45, contact: 0.35, confidence: 0.2 };

function containsAny(text: string, values: string[] = []): boolean {
  const lower = text.toLowerCase();
  return values.some((value) => value.trim() && lower.includes(value.toLowerCase()));
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function gradeFor(score: number): LeadScore['grade'] {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 50) return 'C';
  return 'D';
}

export function scoreLead(strategy: CampaignStrategy, lead: EnrichedCompany): LeadScore {
  const reasons: string[] = [];
  const missingData: string[] = [];
  const warnings: string[] = [];

  let fitScore = 20;
  let contactScore = 0;
  let confidenceScore = 15;

  const combined = [
    lead.companyName,
    lead.industry,
    lead.location,
    lead.description,
    lead.matchReason,
    lead.decisionMakerClues.join(' ')
  ].filter(Boolean).join(' ').toLowerCase();

  if (containsAny(combined, strategy.targetIndustries)) {
    fitScore += 25;
    confidenceScore += 8;
    reasons.push('Industry or business description appears to match the campaign target.');
  } else {
    missingData.push('Industry match is not confirmed from public information.');
  }

  if (lead.website) {
    fitScore += 15;
    confidenceScore += 15;
    reasons.push('Company has a safe public website/domain.');
  } else {
    missingData.push('Company website/domain is missing.');
  }

  if (lead.description) {
    fitScore += 8;
    confidenceScore += 6;
    reasons.push('Discovery source provided a public company description.');
  }

  if (lead.decisionMakerClues.length) {
    fitScore += 12;
    confidenceScore += 10;
    reasons.push(`Decision-maker role clues found: ${lead.decisionMakerClues.slice(0, 3).join(', ')}.`);
  } else {
    missingData.push('No role-based decision-maker clue found on crawled pages.');
  }

  if (containsAny(combined, strategy.negativeFilters)) {
    fitScore -= 25;
    warnings.push('Lead matched one or more campaign negative filters.');
  }

  if (lead.emails.length) {
    const genericCount = lead.emails.filter(looksGenericEmail).length;
    contactScore += genericCount === lead.emails.length ? 28 : 38;
    confidenceScore += 12;
    reasons.push('Public email found on crawled company website pages.');
    if (genericCount === lead.emails.length) warnings.push('Only generic public email addresses were found.');
    warnings.push('Email addresses are public-source only and are not verified.');
  } else {
    missingData.push('Public email missing.');
  }

  if (lead.phones.length) {
    contactScore += 18;
    reasons.push('Public phone number found on crawled company website pages.');
  } else {
    missingData.push('Public phone number missing.');
  }

  if (lead.contactPage) {
    contactScore += 18;
    confidenceScore += 8;
    reasons.push('Contact page detected.');
  } else {
    missingData.push('Contact page missing.');
  }

  if (lead.contactSources.length) {
    contactScore += Math.min(16, lead.contactSources.length * 4);
    confidenceScore += Math.min(18, lead.contactSources.length * 4);
    reasons.push('Contact details include public source URLs for auditability.');
  }

  if (lead.pagesCrawled > 0) {
    confidenceScore += Math.min(18, lead.pagesCrawled * 4);
    reasons.push(`${lead.pagesCrawled} public website page${lead.pagesCrawled === 1 ? '' : 's'} crawled.`);
  } else {
    confidenceScore -= 15;
    missingData.push('No public website pages were crawled.');
  }

  if (lead.crawlWarnings.length) {
    confidenceScore -= 10;
    warnings.push(...lead.crawlWarnings);
  }

  fitScore = clampScore(fitScore);
  contactScore = clampScore(contactScore);
  confidenceScore = clampScore(confidenceScore);
  const weights = strategy.scoringWeights ?? DEFAULT_WEIGHTS;
  const minimumOutreachScore = strategy.minimumOutreachScore ?? 75;
  const totalScore = clampScore((fitScore * weights.fit) + (contactScore * weights.contact) + (confidenceScore * weights.confidence));

  let status: LeadScore['status'] = 'Prospect Company';
  if (lead.website && lead.pagesCrawled === 0) status = 'Needs Enrichment';
  if (lead.website && (lead.emails.length || lead.phones.length || lead.contactPage)) status = 'Enriched Lead';
  if (lead.website && lead.emails.length && lead.contactSources.length && totalScore >= minimumOutreachScore && !containsAny(combined, strategy.negativeFilters)) {
    status = 'Outreach Ready';
  }

  return {
    fitScore,
    contactScore,
    confidenceScore,
    totalScore,
    grade: gradeFor(totalScore),
    status,
    scoringVersion: SCORING_VERSION,
    weights,
    reasons,
    missingData,
    warnings: [...new Set(warnings)]
  };
}
