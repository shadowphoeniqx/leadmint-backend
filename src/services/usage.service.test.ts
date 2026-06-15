import assert from 'node:assert/strict';
import test from 'node:test';
import { monthlyLimitFor, monthlyWindowStart } from './usage.service.js';

test('monthlyWindowStart returns the first day of the UTC month', () => {
  assert.equal(monthlyWindowStart(new Date('2026-06-10T14:30:00.000Z')), '2026-06-01T00:00:00.000Z');
});

test('monthlyLimitFor exposes configured campaign and pipeline limits', () => {
  assert.equal(typeof monthlyLimitFor('campaigns'), 'number');
  assert.equal(typeof monthlyLimitFor('pipeline_runs'), 'number');
});
