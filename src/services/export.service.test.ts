import assert from 'node:assert/strict';
import test from 'node:test';
import { leadsToCsv } from './export.service.js';

test('leadsToCsv escapes commas, quotes, arrays, and nested company rows', () => {
  const csv = leadsToCsv([
    {
      emails: ['hello@example.com', 'sales@example.com'],
      score: { totalScore: 82, fitScore: 80, contactScore: 90, confidenceScore: 70, grade: 'B' },
      companies: { company_name: 'Acme, Ltd', website: 'https://acme.example' },
      outreach_draft: 'Say "hello"'
    }
  ]);

  assert.match(csv, /^company_name,website,/);
  assert.match(csv, /"Acme, Ltd"/);
  assert.match(csv, /hello@example.com; sales@example.com/);
  assert.match(csv, /"Say ""hello"""/);
});
