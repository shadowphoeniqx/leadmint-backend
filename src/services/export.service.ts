type AnyLead = Record<string, any>;

const CSV_COLUMNS = [
  'company_name',
  'website',
  'location',
  'industry',
  'emails',
  'phones',
  'contact_page',
  'status',
  'total_score',
  'fit_score',
  'contact_score',
  'confidence_score',
  'grade',
  'source',
  'source_url',
  'outreach_draft',
  'created_at'
] as const;

function valueFromLead(lead: AnyLead, column: typeof CSV_COLUMNS[number]): unknown {
  const company = Array.isArray(lead.companies) ? lead.companies[0] : lead.companies;
  const raw = lead.raw ?? lead.enriched ?? {};
  const score = lead.score ?? raw.score ?? {};

  switch (column) {
    case 'company_name':
      return lead.company_name ?? company?.company_name ?? raw.companyName;
    case 'website':
      return lead.website ?? company?.website ?? raw.website;
    case 'location':
      return lead.location ?? company?.location ?? raw.location;
    case 'industry':
      return lead.industry ?? company?.industry ?? raw.industry;
    case 'emails':
      return lead.emails ?? raw.emails;
    case 'phones':
      return lead.phones ?? raw.phones;
    case 'contact_page':
      return lead.contact_page ?? raw.contactPage;
    case 'status':
      return lead.status ?? score.status;
    case 'total_score':
      return score.totalScore ?? score.total_score;
    case 'fit_score':
      return score.fitScore ?? score.fit_score;
    case 'contact_score':
      return score.contactScore ?? score.contact_score;
    case 'confidence_score':
      return score.confidenceScore ?? score.confidence_score;
    case 'grade':
      return score.grade;
    case 'source':
      return lead.source ?? company?.source ?? raw.source;
    case 'source_url':
      return lead.source_url ?? company?.source_url ?? raw.sourceUrl;
    case 'outreach_draft':
      return lead.outreach_draft ?? raw.outreachDraft;
    case 'created_at':
      return lead.created_at;
  }
}

function serializeValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join('; ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function csvEscape(value: unknown): string {
  const serialized = serializeValue(value);
  if (!/[",\n\r]/.test(serialized)) return serialized;
  return `"${serialized.replace(/"/g, '""')}"`;
}

export function leadsToCsv(leads: AnyLead[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = leads.map((lead) =>
    CSV_COLUMNS.map((column) => csvEscape(valueFromLead(lead, column))).join(',')
  );
  return [header, ...rows].join('\n');
}
