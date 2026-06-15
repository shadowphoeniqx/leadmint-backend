import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOpenApiDocument } from './openapi.service.js';

test('buildOpenApiDocument exposes Lovable pipeline and feedback endpoints', () => {
  const doc = buildOpenApiDocument();

  assert.equal(doc.openapi, '3.1.0');
  assert.ok(doc.paths['/campaigns/{id}/pipeline-runs']);
  assert.ok(doc.paths['/pipeline-runs/{id}']);
  assert.ok(doc.paths['/leads/{id}/feedback']);
  assert.ok(doc.paths['/bootstrap']);
  assert.ok(doc.paths['/organizations']);
  assert.ok(doc.paths['/organizations/{id}/usage']);
  assert.ok(doc.paths['/organizations/{id}/suppressions']);
  assert.ok(doc.components.schemas.ScoringWeights);
  assert.ok(doc.components.schemas.SuppressionEntry);
});
