import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePublicHttpUrl, originUrl } from './http.js';

test('normalizePublicHttpUrl rejects private and disallowed targets', () => {
  assert.equal(normalizePublicHttpUrl('http://localhost:8080'), null);
  assert.equal(normalizePublicHttpUrl('http://127.0.0.1:8080'), null);
  assert.equal(normalizePublicHttpUrl('https://www.linkedin.com/company/example'), null);
});

test('originUrl normalizes public company pages to the root website', () => {
  assert.equal(originUrl('example.com/contact?utm=1'), 'https://example.com/');
});
