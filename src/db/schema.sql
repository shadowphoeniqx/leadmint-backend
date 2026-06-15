create extension if not exists "uuid-ossp";

create table if not exists organizations (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  slug text unique,
  created_by uuid references auth.users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists organization_memberships (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member', 'viewer')),
  created_at timestamptz default now(),
  unique (organization_id, user_id)
);

create table if not exists campaigns (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  name text not null,
  input jsonb not null,
  strategy jsonb not null,
  scoring_weights jsonb,
  minimum_outreach_score integer default 75,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists companies (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  campaign_id uuid references campaigns(id) on delete cascade,
  company_name text not null,
  website text,
  location text,
  industry text,
  description text,
  source text,
  source_url text,
  match_reason text,
  discovery_query text,
  confidence numeric,
  raw jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (campaign_id, website)
);

create table if not exists leads (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  campaign_id uuid references campaigns(id) on delete cascade,
  company_id uuid references companies(id) on delete cascade,
  emails text[] default '{}',
  phones text[] default '{}',
  contact_page text,
  social_links text[] default '{}',
  contact_sources jsonb default '[]',
  decision_maker_clues text[] default '{}',
  score jsonb,
  status text default 'Prospect Company',
  outreach_draft text,
  crawl_summary jsonb,
  raw jsonb,
  last_enriched_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (company_id)
);

create table if not exists pipeline_runs (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  campaign_id uuid references campaigns(id) on delete cascade,
  status text not null default 'queued',
  stage text not null default 'queued',
  progress jsonb not null default '{}',
  options jsonb not null default '{}',
  error text,
  worker_id text,
  claimed_at timestamptz,
  attempts integer not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists pipeline_events (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  run_id uuid references pipeline_runs(id) on delete cascade,
  type text not null check (type in ('info', 'success', 'warning', 'error')),
  stage text not null,
  message text not null,
  payload jsonb,
  created_at timestamptz default now()
);

create table if not exists lead_feedback (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  reviewer_id uuid references auth.users(id),
  campaign_id uuid references campaigns(id) on delete cascade,
  lead_id uuid references leads(id) on delete cascade,
  verdict text not null check (verdict in ('good_fit', 'bad_fit', 'bad_contact', 'wrong_industry', 'duplicate', 'do_not_contact')),
  notes text,
  corrected_status text,
  corrected_fields jsonb default '{}',
  created_at timestamptz default now()
);

create table if not exists suppression_entries (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  type text not null check (type in ('domain', 'website', 'email', 'company')),
  value text not null,
  normalized_value text not null,
  reason text,
  created_at timestamptz default now(),
  unique (organization_id, type, normalized_value)
);

create table if not exists audit_logs (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid references organizations(id) on delete cascade,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb default '{}',
  created_at timestamptz default now()
);

alter table campaigns add column if not exists organization_id uuid references organizations(id) on delete cascade;
alter table campaigns add column if not exists created_by uuid references auth.users(id);
alter table campaigns add column if not exists scoring_weights jsonb;
alter table campaigns add column if not exists minimum_outreach_score integer default 75;

alter table companies add column if not exists organization_id uuid references organizations(id) on delete cascade;
alter table companies add column if not exists created_by uuid references auth.users(id);
alter table companies add column if not exists discovery_query text;
alter table companies add column if not exists confidence numeric;

alter table leads add column if not exists organization_id uuid references organizations(id) on delete cascade;
alter table leads add column if not exists created_by uuid references auth.users(id);
alter table leads add column if not exists contact_sources jsonb default '[]';
alter table leads add column if not exists crawl_summary jsonb;
alter table leads add column if not exists last_enriched_at timestamptz;
alter table pipeline_events add column if not exists created_by uuid references auth.users(id);
alter table pipeline_runs add column if not exists worker_id text;
alter table pipeline_runs add column if not exists claimed_at timestamptz;
alter table pipeline_runs add column if not exists attempts integer not null default 0;

alter table suppression_entries add column if not exists created_by uuid references auth.users(id);
alter table audit_logs add column if not exists actor_id uuid references auth.users(id);

create index if not exists campaigns_org_created_at_idx on campaigns(organization_id, created_at desc);
create index if not exists campaigns_created_at_idx on campaigns(created_at desc);
create index if not exists companies_org_campaign_idx on companies(organization_id, campaign_id);
create index if not exists companies_campaign_id_idx on companies(campaign_id);
create index if not exists companies_website_idx on companies(website);
create index if not exists leads_org_campaign_idx on leads(organization_id, campaign_id);
create index if not exists leads_campaign_id_idx on leads(campaign_id);
create index if not exists leads_status_idx on leads(status);
create index if not exists pipeline_runs_status_created_at_idx on pipeline_runs(status, created_at);
create index if not exists pipeline_runs_campaign_idx on pipeline_runs(campaign_id, created_at desc);
create index if not exists pipeline_events_run_idx on pipeline_events(run_id, created_at);
create index if not exists lead_feedback_campaign_idx on lead_feedback(campaign_id, created_at desc);
create index if not exists lead_feedback_lead_idx on lead_feedback(lead_id);
create index if not exists suppression_entries_org_idx on suppression_entries(organization_id, created_at desc);
create index if not exists suppression_entries_lookup_idx on suppression_entries(organization_id, type, normalized_value);
create index if not exists audit_logs_org_created_at_idx on audit_logs(organization_id, created_at desc);
create index if not exists audit_logs_entity_idx on audit_logs(entity_type, entity_id);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists organizations_set_updated_at on organizations;
create trigger organizations_set_updated_at
before update on organizations
for each row execute function set_updated_at();

drop trigger if exists campaigns_set_updated_at on campaigns;
create trigger campaigns_set_updated_at
before update on campaigns
for each row execute function set_updated_at();

drop trigger if exists companies_set_updated_at on companies;
create trigger companies_set_updated_at
before update on companies
for each row execute function set_updated_at();

drop trigger if exists leads_set_updated_at on leads;
create trigger leads_set_updated_at
before update on leads
for each row execute function set_updated_at();

drop trigger if exists pipeline_runs_set_updated_at on pipeline_runs;
create trigger pipeline_runs_set_updated_at
before update on pipeline_runs
for each row execute function set_updated_at();

create or replace function is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from organization_memberships
    where organization_id = target_org_id
      and user_id = auth.uid()
  );
$$;

alter table organizations enable row level security;
alter table organization_memberships enable row level security;
alter table campaigns enable row level security;
alter table companies enable row level security;
alter table leads enable row level security;
alter table pipeline_runs enable row level security;
alter table pipeline_events enable row level security;
alter table lead_feedback enable row level security;
alter table suppression_entries enable row level security;
alter table audit_logs enable row level security;

drop policy if exists organizations_member_select on organizations;
create policy organizations_member_select on organizations
for select using (is_org_member(id));

drop policy if exists memberships_member_select on organization_memberships;
create policy memberships_member_select on organization_memberships
for select using (is_org_member(organization_id));

drop policy if exists campaigns_org_access on campaigns;
create policy campaigns_org_access on campaigns
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists companies_org_access on companies;
create policy companies_org_access on companies
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists leads_org_access on leads;
create policy leads_org_access on leads
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists pipeline_runs_org_access on pipeline_runs;
create policy pipeline_runs_org_access on pipeline_runs
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists pipeline_events_org_access on pipeline_events;
create policy pipeline_events_org_access on pipeline_events
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists lead_feedback_org_access on lead_feedback;
create policy lead_feedback_org_access on lead_feedback
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists suppression_entries_org_access on suppression_entries;
create policy suppression_entries_org_access on suppression_entries
for all using (is_org_member(organization_id) or created_by = auth.uid())
with check (is_org_member(organization_id) or created_by = auth.uid());

drop policy if exists audit_logs_org_select on audit_logs;
create policy audit_logs_org_select on audit_logs
for select using (is_org_member(organization_id) or actor_id = auth.uid());

drop policy if exists audit_logs_org_insert on audit_logs;
create policy audit_logs_org_insert on audit_logs
for insert with check (is_org_member(organization_id) or actor_id = auth.uid());
