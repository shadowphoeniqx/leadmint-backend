import assert from 'node:assert/strict';
import test from 'node:test';
import { applyContactSuppressions, isCompanySuppressed, normalizeSuppressionValue } from './suppression.js';
import type { EnrichedCompany, SuppressionEntry } from '../types/index.js';

test('normalizeSuppressionValue stores comparable domains from websites', () => {
  assert.equal(normalizeSuppressionValue('domain', 'https://www.example.co.uk/contact'), 'example.co.uk');
  assert.equal(normalizeSuppressionValue('website', 'www.acme.com/jobs'), 'acme.com');
  assert.equal(normalizeSuppressionValue('email', ' SALES@ACME.COM '), 'sales@acme.com');
});

test('isCompanySuppressed matches company website domains', () => {
  const entries: SuppressionEntry[] = [{
    type: 'domain',
    value: 'acme.com',
    normalizedValue: 'acme.com'
  }];

  assert.equal(isCompanySuppressed({
    companyName: 'Acme Ltd',
    website: 'https://www.acme.com/contact',
    source: 'test'
  }, entries), true);
});

test('applyContactSuppressions removes suppressed emails and matching contact sources', () => {
  const enriched: EnrichedCompany = {
    companyName: 'Acme Ltd',
    website: 'https://acme.com',
    source: 'test',
    emails: ['sales@acme.com', 'hello@other.com'],
    phones: ['0161 000 0000'],
    socialLinks: [],
    contactSources: [
      { type: 'email', value: 'sales@acme.com', sourceUrl: 'https://acme.com/contact', confidence: 'public_page' },
      { type: 'phone', value: '0161 000 0000', sourceUrl: 'https://acme.com/contact', confidence: 'public_page' }
    ],
    decisionMakerClues: [],
    enrichmentNotes: [],
    crawlWarnings: [],
    pagesCrawled: 1
  };

  const result = applyContactSuppressions(enriched, [{
    type: 'email',
    value: 'sales@acme.com',
    normalizedValue: 'sales@acme.com'
  }]);

  assert.deepEqual(result.emails, ['hello@other.com']);
  assert.deepEqual(result.contactSources.map((source) => source.type), ['phone']);
  assert.match(result.enrichmentNotes.at(-1) ?? '', /removed by suppression/);
});
