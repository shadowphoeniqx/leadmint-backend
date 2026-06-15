import assert from 'node:assert/strict';
import test from 'node:test';

test('buildSearchQueries keeps fallback search queries focused and within validation bounds', async () => {
  const { buildSearchQueries } = await import('./campaign.service.js');

  const searchQueries = buildSearchQueries({
    whatYouSell: 'Commercial and end-of-tenancy cleaning services',
    targetCustomer: 'Manchester estate agents, dental clinics, serviced offices, gyms and nurseries with public premises and repeat cleaning needs',
    targetRegion: 'Manchester, UK',
    industries: ['Estate agents'],
    painPointSolved: 'keeping premises clean, presentable and ready for tenants, patients, staff and customers',
    campaignGoal: 'book cleaning quote calls'
  });

  assert.ok(searchQueries.every((query) => query.length <= 180));
  assert.ok(searchQueries.some((query) => query.startsWith('Estate agents Manchester')));
  assert.equal(searchQueries.some((query) => query.includes('dental clinics, serviced offices')), false);
});
