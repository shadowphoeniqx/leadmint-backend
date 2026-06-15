export function buildOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'LeadMint API',
      version: '0.4.0',
      description: 'Compliant B2B lead intelligence API for Lovable frontends.'
    },
    servers: [{ url: '/api' }],
    components: {
      securitySchemes: {
        supabaseJwt: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Optional Supabase user JWT. During early Lovable builds, x-organization-id can be used for tenant context.'
        }
      },
      schemas: {
        ApiError: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {},
                requestId: { type: 'string' }
              },
              required: ['code', 'message', 'requestId']
            }
          }
        },
        ScoringWeights: {
          type: 'object',
          properties: {
            fit: { type: 'number', minimum: 0, maximum: 1, example: 0.45 },
            contact: { type: 'number', minimum: 0, maximum: 1, example: 0.35 },
            confidence: { type: 'number', minimum: 0, maximum: 1, example: 0.2 }
          },
          required: ['fit', 'contact', 'confidence']
        },
        CampaignInput: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            whatYouSell: { type: 'string' },
            targetCustomer: { type: 'string' },
            targetRegion: { type: 'string' },
            industries: { type: 'array', items: { type: 'string' } },
            buyerJobTitles: { type: 'array', items: { type: 'string' } },
            mustHaveSignals: { type: 'array', items: { type: 'string' } },
            excludedSegments: { type: 'array', items: { type: 'string' } },
            preferredContactMethods: { type: 'array', items: { enum: ['email', 'phone', 'contact_form'] } },
            scoringWeights: { $ref: '#/components/schemas/ScoringWeights' },
            minimumOutreachScore: { type: 'integer', minimum: 1, maximum: 100, default: 75 },
            painPointSolved: { type: 'string' },
            campaignGoal: { type: 'string' }
          },
          required: ['whatYouSell', 'targetRegion', 'painPointSolved', 'campaignGoal']
        },
        PipelineRun: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            campaignId: { type: 'string' },
            status: { enum: ['queued', 'running', 'completed', 'failed', 'cancelled'] },
            stage: { enum: ['queued', 'loading_campaign', 'discovering_companies', 'saving_companies', 'enriching_companies', 'completed', 'failed'] },
            progress: { type: 'object' },
            options: { type: 'object' },
            error: { type: 'string' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' }
          }
        },
        LeadFeedback: {
          type: 'object',
          properties: {
            campaignId: { type: 'string', format: 'uuid' },
            verdict: { enum: ['good_fit', 'bad_fit', 'bad_contact', 'wrong_industry', 'duplicate', 'do_not_contact'] },
            notes: { type: 'string' },
            correctedStatus: { enum: ['Prospect Company', 'Needs Enrichment', 'Enriched Lead', 'Verified Lead', 'Outreach Ready'] },
            correctedFields: { type: 'object' }
          },
          required: ['verdict']
        },
        Organization: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            slug: { type: 'string' },
            role: { enum: ['owner', 'admin', 'member', 'viewer'] },
            created_at: { type: 'string' }
          }
        },
        CreateOrganization: {
          type: 'object',
          properties: {
            name: { type: 'string', example: 'Acme Growth Team' },
            slug: { type: 'string', example: 'acme-growth' }
          },
          required: ['name']
        },
        SuppressionEntry: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            type: { enum: ['domain', 'website', 'email', 'company'] },
            value: { type: 'string' },
            normalizedValue: { type: 'string' },
            reason: { type: 'string' },
            createdAt: { type: 'string' }
          },
          required: ['type', 'value']
        },
        CreateSuppressionEntry: {
          type: 'object',
          properties: {
            type: { enum: ['domain', 'website', 'email', 'company'] },
            value: { type: 'string', example: 'example.co.uk' },
            reason: { type: 'string', example: 'Customer requested no contact.' }
          },
          required: ['type', 'value']
        }
      }
    },
    security: [{ supabaseJwt: [] }],
    paths: {
      '/health': {
        get: { summary: 'Health check', responses: { '200': { description: 'Healthy' } } }
      },
      '/ready': {
        get: { summary: 'Readiness check for deployment and Lovable status screens', responses: { '200': { description: 'Ready' }, '503': { description: 'Missing required provider configuration' } } }
      },
      '/bootstrap': {
        get: {
          summary: 'Lovable app bootstrap: auth context, organizations, provider flags, and required headers',
          responses: { '200': { description: 'Bootstrap state' } }
        }
      },
      '/organizations': {
        get: {
          summary: 'List organizations for the signed-in Supabase user',
          responses: { '200': { description: 'Organizations', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Organization' } } } } } }
        },
        post: {
          summary: 'Create organization and owner membership',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateOrganization' } } } },
          responses: { '201': { description: 'Organization created' }, '401': { description: 'Auth required' } }
        }
      },
      '/organizations/{id}/dashboard': {
        get: {
          summary: 'Organization dashboard counts for Lovable home screen',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Dashboard counts' }, '403': { description: 'Not a member' } }
        }
      },
      '/organizations/{id}/usage': {
        get: {
          summary: 'Monthly organization usage and limits for billing/quota UI',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Usage summary' }, '402': { description: 'Usage limit reached' } }
        }
      },
      '/organizations/{id}/audit-logs': {
        get: {
          summary: 'Organization audit timeline',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            { name: 'limit', in: 'query', required: false, schema: { type: 'integer', default: 50, maximum: 100 } }
          ],
          responses: { '200': { description: 'Audit logs' } }
        }
      },
      '/organizations/{id}/suppressions': {
        get: {
          summary: 'List do-not-contact suppressions',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Suppression entries' } }
        },
        post: {
          summary: 'Create or update a suppression entry',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateSuppressionEntry' } } } },
          responses: { '201': { description: 'Suppression saved' } }
        }
      },
      '/organizations/{id}/suppressions/{suppressionId}': {
        delete: {
          summary: 'Delete a suppression entry',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            { name: 'suppressionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
          ],
          responses: { '200': { description: 'Suppression deleted' } }
        }
      },
      '/campaigns': {
        post: {
          summary: 'Create campaign and strategy',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CampaignInput' } } } },
          responses: { '201': { description: 'Campaign created' }, '400': { description: 'Validation error' } }
        }
      },
      '/campaigns/{id}': {
        get: {
          summary: 'Get campaign',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Campaign' }, '404': { description: 'Not found' } }
        }
      },
      '/campaigns/{id}/discover-companies': {
        post: {
          summary: 'Discover public company websites',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Companies' }, '424': { description: 'Search provider unavailable' } }
        }
      },
      '/campaigns/{id}/pipeline-runs': {
        get: {
          summary: 'List campaign pipeline run history',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Pipeline runs' } }
        },
        post: {
          summary: 'Start async discovery and enrichment pipeline',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    discoveryLimit: { type: 'integer', default: 20 },
                    enrichmentLimit: { type: 'integer', default: 10 }
                  }
                }
              }
            }
          },
          responses: { '202': { description: 'Pipeline queued' } }
        }
      },
      '/pipeline-runs/{id}': {
        get: {
          summary: 'Poll pipeline run status and event timeline',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Pipeline run', content: { 'application/json': { schema: { $ref: '#/components/schemas/PipelineRun' } } } } }
        }
      },
      '/campaigns/{id}/companies': {
        get: {
          summary: 'List discovered companies',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Companies' } }
        }
      },
      '/campaigns/{campaignId}/companies/{companyId}/enrich': {
        post: {
          summary: 'Enrich stored company',
          parameters: [
            { name: 'campaignId', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'companyId', in: 'path', required: true, schema: { type: 'string' } }
          ],
          responses: { '200': { description: 'Enriched lead' } }
        }
      },
      '/companies/enrich': {
        post: { summary: 'Enrich manually supplied company', responses: { '200': { description: 'Enriched lead' } } }
      },
      '/campaigns/{id}/leads': {
        get: {
          summary: 'List campaign leads',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Leads' } }
        }
      },
      '/campaigns/{id}/leads/export.csv': {
        get: {
          summary: 'Export stored campaign leads as CSV',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'CSV export', content: { 'text/csv': { schema: { type: 'string' } } } } }
        }
      },
      '/leads/export.csv': {
        post: { summary: 'Export provided leads as CSV', responses: { '200': { description: 'CSV export' } } }
      },
      '/leads/{id}/feedback': {
        post: {
          summary: 'Submit human review feedback for a lead',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LeadFeedback' } } } },
          responses: { '201': { description: 'Feedback saved' } }
        }
      },
      '/campaigns/{id}/feedback-summary': {
        get: {
          summary: 'Summarize campaign lead feedback',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Feedback summary' } }
        }
      },
      '/openapi.json': {
        get: { summary: 'OpenAPI contract', responses: { '200': { description: 'OpenAPI document' } } }
      }
    }
  };
}
