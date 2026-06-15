# LeadMint Lovable Integration Guide

This backend is designed so Lovable can own the UI/UX while the server owns provider keys, crawling policy, scoring, suppression, audit logs, and persistence.

## Auth And Headers

Use Supabase Auth in Lovable. For authenticated backend calls, send:

```http
Authorization: Bearer <supabase_user_jwt>
x-organization-id: <active_organization_uuid>
content-type: application/json
```

Use `GET /api/bootstrap` immediately after sign-in. It returns the auth context, available organizations, active organization, provider readiness flags, and required headers.

## Recommended Screens

1. **Auth / Workspace Gate**
   - Call `GET /api/bootstrap`.
   - If `needsAuth` is true, show Supabase sign-in.
   - If the user has no organizations, show the Create Organization screen.

2. **Create Organization**
   - `POST /api/organizations`
   - Body:
     ```json
     { "name": "Ayo Growth Studio", "slug": "ayo-growth-studio" }
     ```
   - Store the returned organization ID as the active workspace.

3. **Dashboard**
   - `GET /api/organizations/:id/dashboard`
   - Show counts for campaigns, companies, leads, outreach-ready leads, pipeline runs, and suppressions.
   - Use the returned `usage` object to show monthly usage bars and plan-limit warnings.

4. **Usage / Plan Limits**
   - `GET /api/organizations/:id/usage`
   - Show `usage.campaigns`, `usage.pipelineRuns`, `limits.campaigns`, and `limits.pipelineRuns`.
   - If the API returns `USAGE_LIMIT_EXCEEDED`, block the action and show an upgrade/contact-support state.

5. **Campaign Brief**
   - `POST /api/campaigns`
   - Required fields: `whatYouSell`, `targetRegion`, `painPointSolved`, `campaignGoal`.
   - Optional fields map directly to UI controls: industries, buyer job titles, must-have signals, excluded segments, preferred contact methods, scoring weights, minimum outreach score.

6. **Strategy Review**
   - `GET /api/campaigns/:id`
   - Let the user review ICP, buyer personas, search queries, quality rules, and scoring settings.

7. **Run Pipeline**
   - `POST /api/campaigns/:id/pipeline-runs`
   - Body:
     ```json
     { "discoveryLimit": 20, "enrichmentLimit": 10 }
     ```
   - The endpoint returns `pollingPath`.
   - In production queue mode, the API only enqueues. A separate backend worker processes the run.

8. **Pipeline Progress**
   - Poll `GET /api/pipeline-runs/:runId`.
   - Use `run.stage`, `run.status`, `run.progress`, and `events`.
   - Use `GET /api/campaigns/:id/pipeline-runs` for run history.

9. **Lead Inbox**
   - `GET /api/campaigns/:id/leads`
   - Display score, grade, status, public contact sources, warnings, crawl summary, and outreach draft.
   - Make warnings visible: emails are public-source only and not verified.

10. **Suppression / Do Not Contact**
   - `GET /api/organizations/:id/suppressions`
   - `POST /api/organizations/:id/suppressions`
   - `DELETE /api/organizations/:id/suppressions/:suppressionId`
   - Supported suppression types: `domain`, `website`, `email`, `company`.

11. **Lead Review**
    - `POST /api/leads/:id/feedback`
    - Verdicts: `good_fit`, `bad_fit`, `bad_contact`, `wrong_industry`, `duplicate`, `do_not_contact`.

12. **Audit Timeline**
    - `GET /api/organizations/:id/audit-logs`
    - Show campaign creation, pipeline starts, suppression changes, and feedback events.

13. **CSV Export**
    - `GET /api/campaigns/:id/leads/export.csv`

## Frontend Error States

Backend errors use this envelope:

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

Handle these codes in Lovable:

- `UNAUTHORIZED`: ask the user to sign in again.
- `FORBIDDEN`: ask the user to switch workspace or request access.
- `VALIDATION_ERROR`: show field-level validation from `details.fieldErrors`.
- `RATE_LIMITED`: disable the action and retry after the `retry-after` header.
- `USAGE_LIMIT_EXCEEDED`: show a plan limit / upgrade message.
- `FAILED_DEPENDENCY`: provider problem, usually Tavily/OpenAI/Supabase config.
- `NOT_FOUND`: stale route or deleted resource.

## Product Rules To Keep Visible

- No LinkedIn scraping.
- No robots.txt bypass.
- No invented leads or contacts.
- Public website contacts only.
- Emails are public-source only, not verified.
- Suppression rules are applied before crawling companies and before saving extracted email contacts.

## Production Backend Processes

Run two processes in production:

```bash
npm run build
PIPELINE_EXECUTION_MODE=queue npm start
npm run start:worker
```

The web process accepts Lovable requests and writes queued pipeline runs to Supabase. The worker process polls Supabase, claims queued runs, crawls/enriches safely, writes events, and updates progress.
