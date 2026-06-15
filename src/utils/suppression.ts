import { CompanyCandidate, EnrichedCompany, SuppressionEntry, SuppressionType } from '../types/index.js';

const TWO_PART_PUBLIC_SUFFIXES = new Set([
  'ac.uk',
  'co.uk',
  'gov.uk',
  'ltd.uk',
  'me.uk',
  'net.uk',
  'nhs.uk',
  'org.uk',
  'plc.uk'
]);

function hostnameFromInput(input: string): string | null {
  try {
    const withProtocol = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    return new URL(withProtocol).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function registrableDomain(input: string): string | null {
  const hostname = hostnameFromInput(input) ?? input.toLowerCase().replace(/^www\./, '');
  const parts = hostname.split('.').filter(Boolean);
  if (parts.length < 2) return hostname || null;
  if (parts.length === 2) return parts.join('.');

  const suffix = parts.slice(-2).join('.');
  if (TWO_PART_PUBLIC_SUFFIXES.has(suffix)) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

export function normalizeSuppressionValue(type: SuppressionType, value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (type === 'email') return trimmed;
  if (type === 'company') return trimmed.replace(/\s+/g, ' ');
  return registrableDomain(trimmed) ?? trimmed;
}

function emailDomain(email: string): string | null {
  const domain = email.toLowerCase().split('@')[1];
  return domain ? registrableDomain(domain) : null;
}

export function companySuppressionKeys(company: CompanyCandidate): string[] {
  const keys = new Set<string>();
  if (company.companyName) keys.add(`company:${normalizeSuppressionValue('company', company.companyName)}`);
  if (company.website) {
    const domain = normalizeSuppressionValue('domain', company.website);
    keys.add(`domain:${domain}`);
    keys.add(`website:${domain}`);
  }
  return [...keys];
}

export function isCompanySuppressed(company: CompanyCandidate, entries: SuppressionEntry[]): boolean {
  const keys = new Set(companySuppressionKeys(company));
  return entries.some((entry) => keys.has(`${entry.type}:${entry.normalizedValue}`));
}

export function applyContactSuppressions(enriched: EnrichedCompany, entries: SuppressionEntry[]): EnrichedCompany {
  if (!entries.length) return enriched;

  const suppressedEmails = new Set(entries.filter((entry) => entry.type === 'email').map((entry) => entry.normalizedValue));
  const suppressedDomains = new Set(entries
    .filter((entry) => entry.type === 'domain' || entry.type === 'website')
    .map((entry) => entry.normalizedValue));

  const emails = enriched.emails.filter((email) => {
    const normalizedEmail = normalizeSuppressionValue('email', email);
    const domain = emailDomain(email);
    return !suppressedEmails.has(normalizedEmail) && (!domain || !suppressedDomains.has(domain));
  });

  const contactSources = enriched.contactSources.filter((source) => {
    if (source.type !== 'email') return true;
    const normalizedEmail = normalizeSuppressionValue('email', source.value);
    const domain = emailDomain(source.value);
    return !suppressedEmails.has(normalizedEmail) && (!domain || !suppressedDomains.has(domain));
  });

  const removed = enriched.emails.length - emails.length;
  return {
    ...enriched,
    emails,
    contactSources,
    enrichmentNotes: removed > 0
      ? [...enriched.enrichmentNotes, `${removed} public email contact(s) removed by suppression rules.`]
      : enriched.enrichmentNotes
  };
}
