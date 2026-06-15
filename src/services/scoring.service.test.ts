import assert from 'node:assert/strict';
import test from 'node:test';
import { CampaignStrategy, EnrichedCompany } from '../types/index.js';
import { scoreLead } from './scoring.service.js';

const strategy: CampaignStrategy = {
  campaignName: 'Legal IT Manchester',
  icpSummary: 'Small law firms in Manchester',
  targetIndustries: ['Legal services', 'Law firms'],
  buyerPersonas: [{ title: 'Practice Manager', priority: 1, reason: 'Owns operations' }],
  searchQueries: ['small law firms Manchester official website contact'],
  leadQualityRules: ['Must be a law firm with a public website.'],
  negativeFilters: ['recruitment', 'jobs'],
  disallowedSources: ['linkedin.com']
};

const lead: EnrichedCompany = {
  companyName: 'Acme Law',
  website: 'https://acmelaw.example/',
  industry: 'Legal services',
  location: 'Manchester',
  description: 'A law firm for local businesses.',
  source: 'tavily',
  emails: ['hello@acmelaw.example'],
  phones: ['+44 20 7946 0958'],
  contactPage: 'https://acmelaw.example/contact',
  socialLinks: [],
  contactSources: [{
    type: 'email',
    value: 'hello@acmelaw.example',
    sourceUrl: 'https://acmelaw.example/contact',
    confidence: 'public_page'
  }],
  decisionMakerClues: ['practice manager'],
  enrichmentNotes: [],
  crawlWarnings: [],
  pagesCrawled: 3
};

test('scoreLead can be outreach-ready without claiming verification', () => {
  const score = scoreLead(strategy, lead);

  assert.equal(score.status, 'Outreach Ready');
  assert.notEqual(score.status, 'Verified Lead');
  assert.ok(score.warnings.some((warning) => warning.includes('not verified')));
  assert.equal(score.scoringVersion, '2026-06-07-v2');
});

test('scoreLead penalizes negative filters', () => {
  const score = scoreLead(strategy, { ...lead, description: 'Recruitment jobs for legal services' });

  assert.notEqual(score.status, 'Outreach Ready');
  assert.ok(score.warnings.some((warning) => warning.includes('negative filters')));
});

test('scoreLead uses campaign scoring weights and outreach threshold', () => {
  const weighted = scoreLead({
    ...strategy,
    scoringWeights: { fit: 0.8, contact: 0.1, confidence: 0.1 },
    minimumOutreachScore: 95
  }, lead);

  assert.deepEqual(weighted.weights, { fit: 0.8, contact: 0.1, confidence: 0.1 });
  assert.notEqual(weighted.status, 'Outreach Ready');
});
