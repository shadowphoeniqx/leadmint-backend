import { Router } from 'express';
import { env } from '../config/env.js';
import {
  createOrganization,
  createSuppressionEntry,
  deleteSuppressionEntry,
  getMembership,
  getOrganizationDashboard,
  listAuditLogs,
  listOrganizations,
  listSuppressionEntries,
  persistenceConfigured,
  writeAuditLog
} from '../db/supabase.js';
import { asyncHandler, sendData } from '../utils/api.js';
import type { RequestContext } from '../utils/context.js';
import { badRequest, forbidden, unauthorized } from '../utils/errors.js';
import { getUsageForOrganization } from '../services/usage.service.js';
import {
  AuditLogQuerySchema,
  CreateOrganizationSchema,
  SuppressionEntrySchema
} from '../validation/schemas.js';

export const workspaceRouter = Router();

function routeParam(value: string | string[] | undefined, name: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  throw badRequest(`Route parameter "${name}" is required.`);
}

function requireUser(context?: RequestContext) {
  if (!context?.userId) {
    throw unauthorized('Sign in with Supabase Auth before using workspace endpoints.');
  }
  if (env.NODE_ENV === 'production' && context.authMethod !== 'supabase_jwt') {
    throw unauthorized('Supabase JWT authentication is required in production.');
  }
}

async function assertOrganizationAccess(context: RequestContext | undefined, organizationId: string) {
  if (context?.organizationId && context.organizationId !== organizationId) {
    throw forbidden('The x-organization-id header does not match the requested organization.');
  }

  if (env.NODE_ENV !== 'production' && context?.authMethod === 'headers' && context.organizationId === organizationId) {
    return;
  }

  requireUser(context);
  const membership = await getMembership(context!.userId!, organizationId);
  if (membership.error) throw membership.error;
  if (!membership.data) throw forbidden('You are not a member of this organization.');
}

workspaceRouter.get('/bootstrap', asyncHandler(async (_req, res) => {
  const context = res.locals.requestContext;
  const organizations = await listOrganizations(context);
  if (organizations.error) throw organizations.error;

  const activeOrganizationId = context?.organizationId ?? (organizations.data as any[])[0]?.id;
  const usage = activeOrganizationId ? await getUsageForOrganization(activeOrganizationId).catch(() => null) : null;

  return sendData(res, {
    context,
    organizations: organizations.data,
    activeOrganizationId,
    usage,
    needsAuth: !context?.userId,
    config: {
      persistenceConfigured: persistenceConfigured(),
      authMethod: context?.authMethod ?? 'none',
      appOrigin: env.APP_ORIGIN,
      rateLimits: {
        apiMax: env.API_RATE_LIMIT_MAX,
        pipelineMax: env.PIPELINE_RATE_LIMIT_MAX,
        windowMs: env.API_RATE_LIMIT_WINDOW_MS
      },
      providers: {
        search: env.SEARCH_PROVIDER,
        openaiConfigured: Boolean(env.OPENAI_API_KEY),
        tavilyConfigured: Boolean(env.TAVILY_API_KEY)
      }
    },
    lovable: {
      requiredHeaders: ['authorization: Bearer <Supabase JWT>', 'x-organization-id: <organization uuid>'],
      openApiPath: '/api/openapi.json'
    }
  });
}));

workspaceRouter.get('/organizations', asyncHandler(async (_req, res) => {
  requireUser(res.locals.requestContext);
  const result = await listOrganizations(res.locals.requestContext);
  if (result.error) throw result.error;
  return sendData(res, { organizations: result.data }, {
    count: result.data.length,
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));

workspaceRouter.post('/organizations', asyncHandler(async (req, res) => {
  requireUser(res.locals.requestContext);
  const body = CreateOrganizationSchema.parse(req.body);
  const result = await createOrganization({
    name: body.name,
    slug: body.slug,
    context: res.locals.requestContext
  });
  if (result.error) throw result.error;
  if (!result.data) throw badRequest('Supabase is required to create organizations.');

  void writeAuditLog({
    organizationId: (result.data as any).organization.id,
    action: 'organization.created',
    entityType: 'organization',
    entityId: (result.data as any).organization.id,
    metadata: { name: body.name, slug: body.slug },
    context: res.locals.requestContext
  });

  return sendData(res, result.data, { persistence: 'saved' }, 201);
}));

workspaceRouter.get('/organizations/:id/dashboard', asyncHandler(async (req, res) => {
  const organizationId = routeParam(req.params.id, 'id');
  await assertOrganizationAccess(res.locals.requestContext, organizationId);
  const result = await getOrganizationDashboard(organizationId);
  if (result.error) throw result.error;
  const usage = await getUsageForOrganization(organizationId);
  return sendData(res, { dashboard: result.data, usage }, {
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));

workspaceRouter.get('/organizations/:id/usage', asyncHandler(async (req, res) => {
  const organizationId = routeParam(req.params.id, 'id');
  await assertOrganizationAccess(res.locals.requestContext, organizationId);
  const usage = await getUsageForOrganization(organizationId);
  return sendData(res, { usage });
}));

workspaceRouter.get('/organizations/:id/audit-logs', asyncHandler(async (req, res) => {
  const organizationId = routeParam(req.params.id, 'id');
  await assertOrganizationAccess(res.locals.requestContext, organizationId);
  const query = AuditLogQuerySchema.parse(req.query);
  const result = await listAuditLogs(organizationId, query.limit);
  if (result.error) throw result.error;
  return sendData(res, { auditLogs: result.data }, {
    count: result.data.length,
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));

workspaceRouter.get('/organizations/:id/suppressions', asyncHandler(async (req, res) => {
  const organizationId = routeParam(req.params.id, 'id');
  await assertOrganizationAccess(res.locals.requestContext, organizationId);
  const context: RequestContext = {
    authMethod: res.locals.requestContext?.authMethod ?? 'none',
    userId: res.locals.requestContext?.userId,
    organizationId
  };
  const result = await listSuppressionEntries(context);
  if (result.error) throw result.error;
  return sendData(res, { suppressions: result.data }, {
    count: result.data.length,
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'loaded'
  });
}));

workspaceRouter.post('/organizations/:id/suppressions', asyncHandler(async (req, res) => {
  const organizationId = routeParam(req.params.id, 'id');
  await assertOrganizationAccess(res.locals.requestContext, organizationId);
  const body = SuppressionEntrySchema.parse(req.body);
  const context: RequestContext = {
    authMethod: res.locals.requestContext?.authMethod ?? 'none',
    userId: res.locals.requestContext?.userId,
    organizationId
  };
  const result = await createSuppressionEntry({
    organizationId,
    type: body.type,
    value: body.value,
    reason: body.reason,
    context
  });
  if (result.error) throw result.error;

  void writeAuditLog({
    organizationId,
    action: 'suppression.created',
    entityType: 'suppression_entry',
    entityId: (result.data as any)?.id,
    metadata: { type: body.type, value: body.value, normalizedValue: (result.data as any)?.normalizedValue },
    context
  });

  return sendData(res, { suppression: result.data }, {
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'saved'
  }, 201);
}));

workspaceRouter.delete('/organizations/:id/suppressions/:suppressionId', asyncHandler(async (req, res) => {
  const organizationId = routeParam(req.params.id, 'id');
  const suppressionId = routeParam(req.params.suppressionId, 'suppressionId');
  await assertOrganizationAccess(res.locals.requestContext, organizationId);
  const result = await deleteSuppressionEntry(organizationId, suppressionId);
  if (result.error) throw result.error;

  void writeAuditLog({
    organizationId,
    action: 'suppression.deleted',
    entityType: 'suppression_entry',
    entityId: suppressionId,
    metadata: { deleted: Boolean(result.data) },
    context: {
      authMethod: res.locals.requestContext?.authMethod ?? 'none',
      userId: res.locals.requestContext?.userId,
      organizationId
    }
  });

  return sendData(res, { suppression: result.data, deleted: Boolean(result.data) }, {
    persistence: result.skipped ? 'skipped: Supabase env vars not configured' : 'saved'
  });
}));
