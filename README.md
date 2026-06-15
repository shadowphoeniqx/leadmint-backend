# LeadMint Backend

This is a backend-first foundation for LeadMint: a compliant B2B lead intelligence engine that discovers companies, crawls public websites, extracts public contact data, scores lead quality, drafts outreach, and exposes a clean API for a Lovable frontend.

## What this backend does

- Creates campaigns from a business description.
- Uses AI, when configured, to generate an ICP, buyer personas, search queries, qualification questions, and quality rules.
- Discovers company candidates through a provider abstraction.
- Discovers real company websites only; LinkedIn and other blocked/social sources are filtered out.
- Crawls company websites respectfully, checking `robots.txt`, using a configurable user agent, rate delay, page limit, timeout, and byte limit.
- Extracts public emails, phone numbers, contact pages, contact source URLs, public social links, and decision-maker clues from crawled public websites only.
- Scores each lead with transparent reasons and missing-data warnings.
- Supports tunable scoring weights per campaign.
- Drafts short B2B outreach emails without inventing facts.
- Persists campaigns, companies, leads, crawl summaries, scores, and outreach drafts in Supabase when configured.
- Runs async discovery/enrichment pipelines with pollable progress and timeline events.
- Stores human lead-review feedback so campaigns can learn over time.
- Supports organization/user context for a multi-tenant Supabase SaaS setup.
- Provides Lovable bootstrap, organization, dashboard, audit log, and suppression-list endpoints.
- Applies organization suppression rules before crawling companies and before saving email contacts.
- Adds API rate limiting and readiness checks for safer production deployment.
- Supports production queue mode with a separate Supabase-backed pipeline worker.
- Enforces monthly organization usage limits for campaigns and pipeline runs.
- Exports leads as CSV.
- Publishes an OpenAPI contract at `/api/openapi.json`.

## What this backend intentionally does not do

- It does not scrape LinkedIn.
- It does not bypass login pages, paywalls, CAPTCHAs, or bot blocks.
- It does not claim emails are verified unless a verification provider is added.
- It does not send cold emails. It only drafts outreach.

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

The API will run on:

```text
http://localhost:8080
```

Health check:

```bash
curl http://localhost:8080/api/health
```

## Environment variables

Set these in `.env`:

```bash
OPENAI_API_KEY=your_openai_key
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
SEARCH_PROVIDER=tavily
TAVILY_API_KEY=your_tavily_key
APP_ORIGIN=http://localhost:5173
API_RATE_LIMIT_WINDOW_MS=60000
API_RATE_LIMIT_MAX=180
PIPELINE_RATE_LIMIT_MAX=12
PIPELINE_EXECUTION_MODE=inline
PIPELINE_WORKER_POLL_MS=5000
ORG_MONTHLY_CAMPAIGN_LIMIT=100
ORG_MONTHLY_PIPELINE_RUN_LIMIT=250
```

LeadMint is configured for real lead discovery only. Company discovery requires `SEARCH_PROVIDER=tavily` and a valid `TAVILY_API_KEY`; it will not return AI-generated or placeholder leads. Supabase is optional for local testing, but without Supabase the generated campaign is returned with a local ID and persistence is skipped.

## Supabase schema

Run the SQL in:

```text
src/db/schema.sql
```

It creates:

- `organizations`
- `organization_memberships`
- `campaigns`
- `companies`
- `leads`
- `pipeline_runs`
- `pipeline_events`
- `lead_feedback`
- `suppression_entries`
- `audit_logs`

It also adds indexes, upsert constraints, crawl/contact-source fields, `updated_at` triggers, and Supabase RLS policies. For Lovable/Supabase auth, call `POST /api/organizations` after sign-in, store the returned organization ID, and send `Authorization: Bearer <supabase_jwt>` plus `x-organization-id` on backend requests.

## Architecture

```text
src/server.ts                 Express app, security middleware, request IDs, error envelope
src/routes/                   REST API routes for health, workspace, campaigns, pipeline runs, enrichment, feedback, leads, CSV
src/validation/               Zod request and strategy schemas
src/services/campaign.*       Campaign strategy generation and validated fallback
src/services/search.*         Tavily discovery provider and public-website filtering
src/services/crawler.*        Robots-aware respectful website crawler
src/services/enrichment.*     Public contact extraction aggregation
src/services/scoring.*        Transparent lead scoring and status assignment
src/services/pipeline.*       Async pipeline runs, Supabase-backed queue/worker, run history, and event timeline
src/services/usage.*          Monthly usage and quota checks
src/services/lead-workflow.*  Shared crawl/enrich/score/outreach/save workflow
src/services/openapi.*        Lovable-ready OpenAPI contract
src/services/outreach.*       OpenAI-backed outreach draft with safe fallback
src/services/export.*         CSV serialization
src/db/                       Supabase client, persistence helpers, SQL schema
src/utils/                    API helpers, context, errors, rate limits, HTTP safety, extractors, suppressions
```

All external providers are optional except Tavily for real company discovery. Without OpenAI, strategy and outreach use deterministic fallbacks. Without Supabase, create/discover/enrich can still return local responses, but stored reads and campaign CSV export require Supabase.

## Lovable frontend model

Recommended Lovable screens and backend calls:

1. App Bootstrap: `GET /api/bootstrap`
2. Organization Setup: `POST /api/organizations`
3. Dashboard: `GET /api/organizations/:id/dashboard`
4. Usage/Plan Limits: `GET /api/organizations/:id/usage`
5. Campaign Brief: `POST /api/campaigns`
6. Strategy Review: `GET /api/campaigns/:id`
7. Run Pipeline: `POST /api/campaigns/:id/pipeline-runs`
8. Pipeline Progress: poll `GET /api/pipeline-runs/:runId`
9. Pipeline History: `GET /api/campaigns/:id/pipeline-runs`
10. Company Results: `GET /api/campaigns/:id/companies`
11. Lead Inbox: `GET /api/campaigns/:id/leads`
12. Suppressions: `GET/POST /api/organizations/:id/suppressions`
13. Lead Review: `POST /api/leads/:id/feedback`
14. Audit Timeline: `GET /api/organizations/:id/audit-logs`
15. CSV Export: `GET /api/campaigns/:id/leads/export.csv`

Use `/api/openapi.json` as the API contract source of truth for Lovable custom requests. The practical screen-by-screen integration guide lives at `docs/lovable-integration.md`.

For early Lovable builds, pass:

```http
x-organization-id: <organization uuid>
authorization: Bearer <Supabase user JWT>
```

If you do not wire Supabase Auth yet, `x-organization-id` and `x-user-id` can be used as temporary development context headers.

## Production pipeline worker

For local development, keep:

```bash
PIPELINE_EXECUTION_MODE=inline
```

For production, run the web API and worker separately:

```bash
npm run build
PIPELINE_EXECUTION_MODE=queue npm start
npm run start:worker
```

The API process enqueues pipeline runs in Supabase. The worker process claims queued runs, crawls/enriches/scoring leads, writes pipeline events, and updates run progress. Lovable keeps polling the same `GET /api/pipeline-runs/:id` endpoint in both modes.

## API endpoints

All JSON endpoints return:

```json
{
  "data": {},
  "meta": {
    "requestId": "..."
  }
}
```

Errors return:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": {},
    "requestId": "..."
  }
}
```

### Create campaign

```http
POST /api/campaigns
```

Body:

```json
{
  "whatYouSell": "Managed IT support for small businesses",
  "targetCustomer": "Small law firms",
  "targetRegion": "Manchester, UK",
  "industries": ["Legal services", "Law firms"],
  "companySize": "1-50 employees",
  "buyerJobTitles": ["Managing Partner", "Practice Manager", "Operations Manager"],
  "mustHaveSignals": ["Mentions cybersecurity", "Uses Microsoft 365"],
  "excludedSegments": ["Recruitment agencies"],
  "preferredContactMethods": ["email", "contact_form"],
  "scoringWeights": { "fit": 0.45, "contact": 0.35, "confidence": 0.2 },
  "minimumOutreachScore": 75,
  "painPointSolved": "Slow IT support, Microsoft 365 issues, poor cybersecurity basics",
  "campaignGoal": "Book discovery calls"
}
```

Response:

```json
{
  "data": {
    "campaign": {
      "id": "...",
      "name": "Legal IT Support Manchester",
      "input": {},
      "strategy": {}
    }
  },
  "meta": {
    "persistence": "saved",
    "requestId": "..."
  }
}
```

### Get campaign

```http
GET /api/campaigns/:id
```

### Discover companies

```http
POST /api/campaigns/:id/discover-companies
```

Body:

```json
{
  "strategy": {
    "campaignName": "Example",
    "icpSummary": "Small law firms in Manchester that need managed IT support.",
    "targetIndustries": ["Legal services"],
    "buyerPersonas": [
      {
        "title": "Practice Manager",
        "priority": 1,
        "reason": "Owns day-to-day operations and supplier selection."
      }
    ],
    "searchQueries": ["small law firms Manchester contact"],
    "leadQualityRules": ["Company must be a law firm with a public website."],
    "negativeFilters": ["jobs", "recruitment", "linkedin.com"]
  },
  "limit": 10
}
```

When Supabase is configured, the backend can fetch the strategy from the stored campaign. When Supabase is not configured, send the strategy in the request body.
Discovery returns root company websites, never LinkedIn URLs, and does not fabricate companies if the search provider is unavailable.

### Start async pipeline

```http
POST /api/campaigns/:id/pipeline-runs
```

Body:

```json
{
  "discoveryLimit": 20,
  "enrichmentLimit": 10
}
```

Response:

```json
{
  "data": {
    "run": {
      "id": "...",
      "campaignId": "...",
      "status": "queued",
      "stage": "queued",
      "progress": {
        "totalSteps": 3,
        "completedSteps": 0,
        "companiesDiscovered": 0,
        "companiesSaved": 0,
        "companiesEnriched": 0,
        "leadsReady": 0
      }
    },
    "events": []
  },
  "meta": {
    "pollingPath": "/api/pipeline-runs/..."
  }
}
```

### Poll pipeline status

```http
GET /api/pipeline-runs/:id
```

Lovable should poll this until `data.run.status` is `completed` or `failed`, then refresh companies and leads.

### List discovered companies

```http
GET /api/campaigns/:id/companies
```

### Enrich a stored company

```http
POST /api/campaigns/:campaignId/companies/:companyId/enrich
```

This loads the stored campaign strategy and company, crawls the public website respectfully, scores the lead, drafts outreach, and upserts the lead.

### Enrich a company manually

```http
POST /api/companies/enrich
```

Body:

```json
{
  "campaign": {
    "whatYouSell": "Managed IT support for small businesses",
    "targetCustomer": "Small law firms",
    "targetRegion": "Manchester, UK",
    "painPointSolved": "Slow IT support and poor cybersecurity basics",
    "campaignGoal": "Book discovery calls"
  },
  "strategy": {
    "campaignName": "Legal IT Support Manchester",
    "icpSummary": "Small law firms in Manchester",
    "targetIndustries": ["Legal services", "Law firms"],
    "buyerPersonas": [
      {
        "title": "Practice Manager",
        "priority": 1,
        "reason": "Owns operations and supplier decisions."
      }
    ],
    "searchQueries": ["small law firms Manchester official website contact"],
    "leadQualityRules": ["Company must match the target industry and have a public website."],
    "negativeFilters": ["jobs", "recruitment", "linkedin.com"]
  },
  "company": {
    "companyName": "Example Law",
    "website": "https://example.com",
    "source": "manual"
  }
}
```

Response includes:

```json
{
  "data": {
    "crawlSummary": {
      "pagesCrawled": 3,
      "skipped": [],
      "robots": [],
      "warnings": [],
      "policy": {}
    },
    "enriched": {
      "emails": [],
      "phones": [],
      "contactSources": [],
      "enrichmentNotes": []
    },
    "score": {
      "fitScore": 0,
      "contactScore": 0,
      "confidenceScore": 0,
      "totalScore": 0,
      "grade": "C",
      "status": "Enriched Lead",
      "warnings": []
    },
    "outreachDraft": ""
  }
}
```

### List and export leads

```http
GET /api/campaigns/:id/leads
GET /api/campaigns/:id/leads/export.csv
POST /api/leads/export.csv
```

`POST /api/leads/export.csv` accepts `{ "leads": [...] }` for local/no-Supabase workflows.

### Lead feedback loop

```http
POST /api/leads/:id/feedback
GET /api/campaigns/:id/feedback-summary
```

Feedback body:

```json
{
  "campaignId": "00000000-0000-0000-0000-000000000000",
  "verdict": "good_fit",
  "notes": "Strong ICP match and public contact route.",
  "correctedStatus": "Outreach Ready",
  "correctedFields": {
    "industry": "Legal services"
  }
}
```

Feedback verdicts:

- good_fit
- bad_fit
- bad_contact
- wrong_industry
- duplicate
- do_not_contact

Lead statuses:

- Prospect Company
- Needs Enrichment
- Enriched Lead
- Outreach Ready

`Verified Lead` remains a reserved status for a future verification provider. This backend does not mark public-source emails as verified.

## Next backend upgrades

1. Add Google Places provider for local companies.
2. Add Companies House provider for UK company validation.
3. Add email verification provider.
4. Move in-process pipeline runs to a durable worker queue such as BullMQ, Cloud Tasks, or Temporal.
5. Add billing, usage limits, and API keys per organization.
6. Use lead feedback to automatically tune campaign scoring and search queries.
